import type { SyncLiveWakeHint } from "@store/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FiberHandle from "effect/FiberHandle";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { makeBackoff, type Backoff } from "./backoff";
import { SyncEngine } from "./engine";
import {
  DEFAULT_DIGEST_VERIFICATION_INTERVAL_MILLIS,
  type DigestVerificationCadence,
} from "./replica/cadence";
import {
  initialSessionState,
  step,
  type Cadence,
  type SessionCommand,
  type SessionEvent,
  type SessionState,
  type SessionStep,
  type StepOutcome,
  type SyncWakeReason,
} from "./session-state";
import { restingPhase, SyncStateRef, type SyncPhase, type SyncState } from "./sync-state";
import { dispositionFor, type SyncCycleFailure } from "./transport";

export type { SyncWakeReason } from "./session-state";

export type SyncCatchUpOutcome = "advanced" | "unchanged";

export type SyncSchedulerPolicy = {
  readonly activePoll: Duration.Duration;
  readonly backoffMax?: Duration.Duration;
  readonly hiddenPoll: Duration.Duration;
  readonly liveIdlePoll: Duration.Duration;
  readonly minPoll?: Duration.Duration;
  readonly maxRetryAfter?: Duration.Duration;
  readonly digestVerificationIntervalMillis?: DigestVerificationCadence;
  readonly pullMaxBytes?: number;
};

const DEFAULT_MAX_RETRY_AFTER = Duration.minutes(5);

const DEFAULT_BACKOFF_MAX = Duration.minutes(5);

const PULL_FLOOR = Duration.minutes(1);

const LIVE_IDLE_PULL = Duration.minutes(15);

export const defaultHttpPollPolicy: SyncSchedulerPolicy = {
  activePoll: PULL_FLOOR,
  backoffMax: DEFAULT_BACKOFF_MAX,
  hiddenPoll: Duration.minutes(5),
  liveIdlePoll: LIVE_IDLE_PULL,
  minPoll: PULL_FLOOR,
  maxRetryAfter: DEFAULT_MAX_RETRY_AFTER,
  digestVerificationIntervalMillis: DEFAULT_DIGEST_VERIFICATION_INTERVAL_MILLIS,
};

export type SyncSchedulerOptions = { readonly recovers?: boolean };

type Completion = Extract<SessionEvent, { readonly _tag: "stepEnded" | "timer" }>;

type Incoming = Exclude<SessionEvent, Completion> | (Completion & { readonly generation: number });

type RunCommand = Extract<SessionCommand, { readonly _tag: "run" }>;

const PHASE_OF_STEP = {
  register: "registering",
  upload: "uploading",
  catchUp: "catchingUp",
  recover: "recovering",
} as const satisfies Record<SessionStep, SyncPhase>;

const projectSession =
  (before: SessionState, after: SessionState) =>
  (current: SyncState): SyncState => {
    const { suspended: shown, ...rest } = current;
    const running = after.running;
    const phase =
      running === undefined
        ? restingPhase(current.cursor)
        : before.running?.step === running.step
          ? current.phase
          : PHASE_OF_STEP[running.step];
    const base = { ...rest, phase, live: after.live, owner: after.owner };
    if (after.suspended === undefined) return base;
    const { reason, message } = after.suspended;
    return {
      ...base,
      suspended: shown?.retryAt === undefined ? { reason, message } : { ...shown, reason, message },
    };
  };

const withRetryAt =
  (retryAt: number | undefined) =>
  (current: SyncState): SyncState => {
    if (current.suspended === undefined || current.suspended.retryAt === retryAt) return current;
    const { reason, message } = current.suspended;
    return {
      ...current,
      suspended: retryAt === undefined ? { reason, message } : { reason, message, retryAt },
    };
  };

const makeCadences = (policy: SyncSchedulerPolicy) => {
  const backoffMax = policy.backoffMax ?? DEFAULT_BACKOFF_MAX;
  const floor = policy.minPoll ?? Duration.zero;
  const growing = (base: Duration.Duration) =>
    makeBackoff({ base, max: Duration.max(base, backoffMax), floor });
  const constant = (base: Duration.Duration) => makeBackoff({ base, max: base, floor });
  return Effect.all({
    active: growing(policy.activePoll),
    hidden: growing(policy.hiddenPoll),
    live: constant(policy.liveIdlePoll),
    slow: constant(policy.hiddenPoll),
  }) satisfies Effect.Effect<Record<Cadence, Backoff>>;
};

const makeScheduler = Effect.fn("SyncScheduler.make")(function* (
  policy: SyncSchedulerPolicy,
  recovers: boolean,
) {
  const engine = yield* SyncEngine;
  const state = yield* SyncStateRef;
  const lifetime = yield* Scope.fork(yield* Effect.scope);
  const task = yield* FiberHandle.make<void, never>().pipe(Scope.provide(lifetime));
  const events = yield* Queue.unbounded<Incoming>();
  yield* Scope.addFinalizer(lifetime, Queue.shutdown(events));
  const session = yield* Ref.make(initialSessionState);
  const generation = yield* Ref.make(0);
  const nextGeneration = Ref.updateAndGet(generation, (n) => n + 1);
  const cancelTask = Effect.andThen(nextGeneration, FiberHandle.clear(task));
  const cadences = yield* makeCadences(policy);
  const reduce = step({
    canRecover: recovers,
    maxRetryAfterMillis: Duration.toMillis(policy.maxRetryAfter ?? DEFAULT_MAX_RETRY_AFTER),
  });

  const offer = (incoming: Incoming) => Queue.offer(events, incoming).pipe(Effect.asVoid);

  const supervised = <A>(effect: Effect.Effect<A>, fallback: A): Effect.Effect<A> =>
    Effect.catchCauseIf(
      effect,
      (cause) => !Cause.hasInterrupts(cause),
      (cause) => Effect.logError("sync.session_defect", cause).pipe(Effect.as(fallback)),
    );

  const hintApplied = (hint: SyncLiveWakeHint): Effect.Effect<boolean> =>
    recovers
      ? supervised(engine.hintApplied(hint).pipe(Effect.orElseSucceed(() => false)), false)
      : Effect.succeed(false);

  const handlerFor = (command: RunCommand): Effect.Effect<boolean, SyncCycleFailure> => {
    switch (command.step) {
      case "register":
        return Effect.as(engine.ensureRegistered, false);
      case "upload":
        return Effect.as(engine.drainUploads, false);
      case "catchUp":
        return Effect.map(engine.catchUp, (outcome) => outcome === "advanced");
      case "recover":
        return !recovers || command.code === undefined
          ? Effect.succeed(false)
          : Effect.as(engine.recover(command.code), false);
    }
  };

  const failedOutcome = Effect.fn("SyncScheduler.failedOutcome")(function* (
    stepName: SessionStep,
    error: SyncCycleFailure,
  ) {
    const disposition = dispositionFor(error);
    if (disposition._tag === "suspend" || (disposition._tag === "retry" && disposition.suspect)) {
      yield* Effect.logWarning("sync.step_failed").pipe(
        Effect.annotateLogs({
          step: stepName,
          failure: error._tag,
          message: error.message,
        }),
      );
    }
    return { _tag: "failed", disposition } satisfies StepOutcome;
  });

  const runStep = Effect.fn("SyncScheduler.runStep")(function* (command: RunCommand) {
    const current = yield* nextGeneration;
    const report = (outcome: StepOutcome) =>
      offer({ _tag: "stepEnded", generation: current, step: command.step, outcome });
    const reported = handlerFor(command).pipe(
      Effect.matchEffect({
        onSuccess: (advanced): Effect.Effect<StepOutcome> =>
          Effect.succeed({ _tag: "done", advanced }),
        onFailure: (error) => failedOutcome(command.step, error),
      }),
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterrupts(cause),
        (cause) =>
          Effect.logError("sync.step_defect", cause).pipe(
            Effect.annotateLogs({ step: command.step }),
            Effect.as({
              _tag: "failed",
              disposition: { _tag: "retry", delayMillis: undefined },
            } satisfies StepOutcome),
          ),
      ),
      Effect.flatMap(report),
      Effect.onInterrupt(() => report({ _tag: "interrupted" })),
    );
    yield* FiberHandle.run(task, reported);
  });

  const cancelSleep = cancelTask.pipe(
    Effect.andThen(SubscriptionRef.update(state, withRetryAt(undefined))),
  );

  const arm = Effect.fn("SyncScheduler.arm")(function* (delay: Duration.Duration) {
    if (!Duration.isFinite(delay)) return yield* cancelSleep;
    const current = yield* nextGeneration;
    yield* FiberHandle.run(
      task,
      Effect.delay(offer({ _tag: "timer", generation: current }), delay),
    );
    const retryAt = (yield* Clock.currentTimeMillis) + Duration.toMillis(delay);
    yield* SubscriptionRef.update(state, withRetryAt(retryAt));
  });

  const resetCadences = Effect.forEach(Object.values(cadences), (cadence) => cadence.reset, {
    discard: true,
  });

  const execute = (command: SessionCommand): Effect.Effect<void> => {
    switch (command._tag) {
      case "run":
        return runStep(command);
      case "interrupt":
        return cancelTask;
      case "sleep":
        return (command.reset ? resetCadences : Effect.void).pipe(
          Effect.andThen(cadences[command.cadence].next),
          Effect.flatMap(arm),
        );
      case "sleepFor":
        return arm(Duration.millis(command.millis));
      case "cancelSleep":
        return cancelSleep;
      case "recheck":
        return offer({ _tag: "wake", reason: "live", hint: command.hint });
    }
  };

  const isStale = Effect.fn("SyncScheduler.isStale")(function* (event: Incoming) {
    if (event._tag === "stepEnded" || event._tag === "timer")
      return event.generation !== (yield* Ref.get(generation));
    if (event._tag !== "wake" || event.reason !== "live" || event.hint === undefined) return false;
    return yield* hintApplied(event.hint);
  });

  const handle = Effect.fn("SyncScheduler.handle")(function* (incoming: Incoming) {
    if (yield* isStale(incoming)) return;
    const { project, commands } = yield* Ref.modify(session, (before) => {
      const [after, commands] = reduce(before, incoming);
      return [{ project: projectSession(before, after), commands }, after];
    });
    yield* SubscriptionRef.update(state, project);
    if (incoming._tag === "timer") {
      yield* SubscriptionRef.update(state, withRetryAt(undefined));
    }
    yield* Effect.forEach(commands, (command) => supervised(execute(command), undefined), {
      discard: true,
    });
  });

  const loop = Effect.forever(
    Queue.take(events).pipe(Effect.flatMap((incoming) => supervised(handle(incoming), undefined))),
  );
  yield* Effect.forkIn(loop, lifetime);

  return SyncScheduler.of({
    state: SubscriptionRef.changes(state),
    wake: (reason, hint) =>
      offer(hint === undefined ? { _tag: "wake", reason } : { _tag: "wake", reason, hint }),
    setVisible: (visible) => offer({ _tag: "visible", visible }),
    setNetworkOwner: (owned) => offer({ _tag: "owner", owned }),
    setLiveConnected: (connected) => offer({ _tag: "live", connected }),
    shutdown: Scope.close(lifetime, Exit.void),
  });
});

export class SyncScheduler extends Context.Service<
  SyncScheduler,
  {
    readonly state: Stream.Stream<SyncState>;
    readonly wake: (reason: SyncWakeReason, hint?: SyncLiveWakeHint) => Effect.Effect<void>;
    readonly setVisible: (visible: boolean) => Effect.Effect<void>;
    readonly setNetworkOwner: (owner: boolean) => Effect.Effect<void>;
    readonly setLiveConnected: (connected: boolean) => Effect.Effect<void>;
    readonly shutdown: Effect.Effect<void>;
  }
>()("@store/sync/SyncScheduler") {
  static readonly layer = (policy: SyncSchedulerPolicy, options: SyncSchedulerOptions = {}) =>
    Layer.effect(SyncScheduler, makeScheduler(policy, options.recovers ?? true));
}
