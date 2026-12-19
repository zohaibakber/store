import { accumulateNotice, mergeAccumulators, noticeAffects } from "@store/client-db";
import type { NoticeAccumulator, ReplicaCommitNotice } from "@store/client-db";
import type { AnalyticsStore, InventorySource } from "@store/client-db/node-analytics";
import {
  insightsDayOf,
  stockPolicyVersion,
  type AnalyticsRun,
  type AnalyticsStatus,
  type InsightsContext,
} from "@store/contracts";
import { causeDiagnostics } from "@store/contracts/diagnostics";
import type { InsightsChange } from "@store/contracts/replica";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Data from "effect/Data";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { makeChangeJournal, RELEVANT_ENTITIES } from "./analytics-changes";
import { refreshAnalytics } from "./analytics-pipeline";

const PROGRESS_STEPS = 20;
const CLEANUP_BATCH = 5_000;
const ROLLOVER_CHECK = Duration.minutes(15);

const TIMING = {
  startDelay: Duration.seconds(2),
  settle: Duration.millis(750),
  minGap: Duration.seconds(5),
  retryDelay: Duration.seconds(5),
  retries: 2,
};

type Progress = { readonly done: number; readonly total: number };

type Phase = Data.TaggedEnum<{
  Idle: {};
  Scheduled: {};
  Cleaning: {};
  Running: { readonly progress: Progress | null };
}>;
const Phase = Data.taggedEnum<Phase>();

type SchedulerState = {
  readonly published: AnalyticsRun | undefined;
  readonly desired: InsightsContext | undefined;
  readonly pending: NoticeAccumulator | undefined;
  readonly verify: boolean;
  readonly failure: string | null;
  readonly phase: Phase;
};

const FAILURE_MESSAGE = "The insights could not be recalculated.";

const progressStep = (progress: Progress | null) => {
  if (progress === null) return -1;
  return progress.total === 0
    ? PROGRESS_STEPS
    : Math.floor((progress.done * PROGRESS_STEPS) / progress.total);
};

const sameInsightsChange = (a: InsightsChange, b: InsightsChange) =>
  a.revision === b.revision &&
  a.state === b.state &&
  progressStep(a.progress) === progressStep(b.progress);

const stateOf = (phase: Phase, hasRun: boolean): InsightsChange["state"] =>
  phase._tag === "Idle" ? "idle" : hasRun ? "refreshing" : "building";

const progressOf = (phase: Phase): Progress | null =>
  phase._tag === "Running" ? phase.progress : null;

const contextMoved = (desired: InsightsContext | undefined, context: InsightsContext) =>
  desired !== undefined &&
  (stockPolicyVersion(desired.policy) !== stockPolicyVersion(context.policy) ||
    desired.utcOffsetMinutes !== context.utcOffsetMinutes);

export type AnalyticsScheduler = {
  readonly notify: (notice: ReplicaCommitNotice) => Effect.Effect<void>;
  readonly observe: (context: InsightsContext) => Effect.Effect<AnalyticsStatus>;
  readonly events: Stream.Stream<InsightsChange>;
};

export const makeAnalyticsScheduler = Effect.fn("AnalyticsScheduler.make")(function* (deps: {
  readonly source: InventorySource;
  readonly store: AnalyticsStore;
}) {
  const firstRun = yield* deps.store.publishedRun();
  const wake = yield* Queue.dropping<void>(1);
  const journal = yield* makeChangeJournal();
  const state = yield* SubscriptionRef.make<SchedulerState>({
    published: firstRun,
    desired: undefined,
    pending: undefined,
    verify: true,
    failure: null,
    phase: Phase.Idle(),
  });
  const reportProgress = (done: number, total: number) =>
    SubscriptionRef.update(state, (current) =>
      current.phase._tag === "Running"
        ? { ...current, phase: Phase.Running({ progress: { done, total } }) }
        : current,
    );

  const cleanup = Effect.fn("AnalyticsScheduler.cleanup")(function* () {
    const { published } = yield* SubscriptionRef.get(state);
    yield* deps.store
      .discardSuperseded({
        keepResults: published === undefined ? [] : [published.runId],
        keepWork: [],
        limit: CLEANUP_BATCH,
      })
      .pipe(Effect.tap(Effect.yieldNow), Effect.repeat({ while: (removed) => removed > 0 }));
    yield* deps.store.checkpoint().pipe(Effect.ignore);
  });

  const runOnce = Effect.fn("AnalyticsScheduler.runOnce")(function* () {
    const {
      desired: context,
      pending,
      verify: verifyStamp,
    } = yield* SubscriptionRef.getAndUpdate(state, (current) =>
      current.desired === undefined
        ? current
        : {
            ...current,
            pending: undefined,
            verify: false,
            phase: Phase.Running({ progress: null }),
          },
    );
    if (context === undefined) return;
    const value = yield* refreshAnalytics(
      { ...deps, changes: journal, progress: reportProgress },
      { context, pending, verifyStamp },
    ).pipe(
      // Each attempt checks the published stamp and publishes its results transactionally.
      Effect.retry({ schedule: Schedule.spaced(TIMING.retryDelay), times: TIMING.retries }),
      Effect.onError(() =>
        SubscriptionRef.update(state, (current) => ({
          ...current,
          verify: current.verify || verifyStamp,
          pending:
            pending === undefined ? current.pending : mergeAccumulators(pending, current.pending),
        })),
      ),
    );
    yield* SubscriptionRef.update(state, (current) => ({
      ...current,
      failure: null,
      phase: Phase.Cleaning(),
      published: value.kind === "none" ? current.published : value.run,
      pending:
        value.kind !== "none" &&
        current.pending !== undefined &&
        current.pending.generationId === value.run.sourceGeneration &&
        current.pending.version <= value.run.sourceVersion
          ? undefined
          : current.pending,
    }));
    if (value.kind !== "none") yield* cleanup();
    const again = yield* SubscriptionRef.modify(state, (current) => {
      const rerun = current.pending !== undefined || contextMoved(current.desired, context);
      return [rerun, { ...current, phase: rerun ? Phase.Scheduled() : Phase.Idle() }];
    });
    if (again) yield* Queue.offer(wake, undefined);
    yield* Effect.sleep(TIMING.minGap);
  });

  const cycle = Effect.fn("AnalyticsScheduler.cycle")(
    function* (first: boolean) {
      yield* Queue.take(wake);
      yield* Effect.sleep(first ? TIMING.startDelay : TIMING.settle);
      yield* Queue.clear(wake);
      if (first) yield* cleanup();
      yield* runOnce();
    },
    Effect.catchCauseIf(
      (cause) => !Cause.hasInterrupts(cause),
      (cause) =>
        Effect.logWarning("AnalyticsScheduler.cycle_failed").pipe(
          Effect.annotateLogs(causeDiagnostics(cause)),
          Effect.andThen(
            SubscriptionRef.update(state, (current) => ({
              ...current,
              failure: FAILURE_MESSAGE,
              phase: Phase.Idle(),
            })),
          ),
        ),
    ),
  );

  yield* cycle(true).pipe(Effect.andThen(cycle(false).pipe(Effect.forever)), Effect.forkScoped);

  const schedule = SubscriptionRef.update(state, (current) =>
    current.phase._tag === "Idle" ? { ...current, phase: Phase.Scheduled() } : current,
  ).pipe(Effect.andThen(Queue.offer(wake, undefined)));

  yield* Effect.gen(function* () {
    const { desired: context, published: run } = yield* SubscriptionRef.get(state);
    const now = yield* Clock.currentTimeMillis;
    if (
      context !== undefined &&
      run !== undefined &&
      run.today !== insightsDayOf(now, context.utcOffsetMinutes)
    ) {
      yield* schedule;
    }
  }).pipe(
    Effect.withSpan("AnalyticsScheduler.checkRollover"),
    Effect.repeat(Schedule.spaced(ROLLOVER_CHECK)),
    Effect.forkScoped,
  );

  return {
    notify: Effect.fn("AnalyticsScheduler.notify")(function* (notice: ReplicaCommitNotice) {
      yield* journal.record(notice);
      const relevant =
        notice.fullInvalidation === true ||
        RELEVANT_ENTITIES.some((entity) => noticeAffects(notice, entity));
      if (!relevant) return;
      const current = yield* SubscriptionRef.updateAndGet(state, (latest) => ({
        ...latest,
        pending: accumulateNotice(latest.pending, notice),
      }));
      if (current.desired !== undefined) yield* schedule;
    }),
    observe: Effect.fn("AnalyticsScheduler.observe")(function* (context: InsightsContext) {
      const now = yield* Clock.currentTimeMillis;
      const { status, stale } = yield* SubscriptionRef.modify(state, (current) => {
        const run = current.published;
        const policyCurrent =
          run === undefined ||
          (run.policyVersion === stockPolicyVersion(context.policy) &&
            run.utcOffsetMinutes === context.utcOffsetMinutes);
        const dateCurrent =
          run === undefined || run.today === insightsDayOf(now, context.utcOffsetMinutes);
        const stale =
          current.desired === undefined ||
          run === undefined ||
          !policyCurrent ||
          !dateCurrent ||
          current.pending !== undefined ||
          current.verify;
        const phase = stale && current.phase._tag === "Idle" ? Phase.Scheduled() : current.phase;
        const status: AnalyticsStatus = {
          state: stateOf(phase, run !== undefined),
          progress: progressOf(phase),
          policyCurrent,
          dateCurrent,
          failure: current.failure,
        };
        return [
          { status, stale },
          { ...current, desired: context, phase },
        ];
      });
      if (stale) yield* Queue.offer(wake, undefined);
      return status;
    }),
    events: SubscriptionRef.changes(state).pipe(
      // Publish the new revision with its final idle or scheduled state.
      Stream.filter(({ phase }) => phase._tag !== "Cleaning"),
      Stream.map(({ published, phase }): InsightsChange => ({
        revision: published?.revision ?? 0,
        state: stateOf(phase, published !== undefined),
        progress: progressOf(phase),
      })),
      Stream.changesWith(sameInsightsChange),
    ),
  } satisfies AnalyticsScheduler;
});
