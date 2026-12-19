import {
  NOTICE_BUFFER_CAPACITY,
  offerCoalescing,
  type ReplicaCommitNotice as ClientCommitNotice,
} from "@store/client-db";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

import {
  analyticsNoticeOf,
  AnalyticsWorkerFailure,
  type AnalyticsWorkerBoot,
} from "./analytics-rpc";
import type { ReplicaCommitNotice } from "./replica-rpc";
import { spawnNodeAnalyticsWorker } from "./worker-process";

type AnalyticsWorkerLaunch = {
  readonly workerPath: string;
  readonly boot: typeof AnalyticsWorkerBoot.Type;
};

const ANALYTICS_POLICY = {
  bootTimeout: Duration.seconds(20),
  maxFailedStarts: 3,
  stableAfter: Duration.seconds(30),
  cooldown: Duration.minutes(2),
};

export type AnalyticsController = {
  readonly attach: (
    port: MessagePort,
  ) => Effect.Effect<Effect.Effect<void>, AnalyticsWorkerFailure, Scope.Scope>;
  readonly notify: (notice: typeof ReplicaCommitNotice.Type) => Effect.Effect<void>;
};

const unavailable = (message: string) => new AnalyticsWorkerFailure({ message });

export const makeAnalyticsController = (options: {
  readonly launch: AnalyticsWorkerLaunch;
}): Effect.Effect<AnalyticsController, never, Scope.Scope> =>
  Effect.gen(function* () {
    const failures = yield* Ref.make({ count: 0, at: 0 });
    const notices = yield* Queue.bounded<ClientCommitNotice>(NOTICE_BUFFER_CAPACITY);

    const noteFailure = Effect.fnUntraced(function* (startedAt: number | undefined) {
      const now = yield* Clock.currentTimeMillis;
      const quick =
        startedAt === undefined ||
        now - startedAt < Duration.toMillis(ANALYTICS_POLICY.stableAfter);
      yield* Ref.update(failures, (current) => ({
        count: quick ? current.count + 1 : 1,
        at: now,
      }));
    });

    const attach = Effect.fn("AnalyticsController.attach")(function* (port: MessagePort) {
      const recent = yield* Ref.get(failures);
      const now = yield* Clock.currentTimeMillis;
      if (recent.count >= ANALYTICS_POLICY.maxFailedStarts) {
        if (now - recent.at < Duration.toMillis(ANALYTICS_POLICY.cooldown)) {
          yield* Effect.sleep(
            Duration.millis(recent.at + Duration.toMillis(ANALYTICS_POLICY.cooldown) - now),
          );
        }
        yield* Ref.set(failures, { count: 0, at: 0 });
      }
      const process = yield* spawnNodeAnalyticsWorker(options.launch);
      yield* process.client.Ready().pipe(
        Effect.andThen(() => process.client.AttachRenderer({ port })),
        Effect.timeoutOrElse({
          duration: ANALYTICS_POLICY.bootTimeout,
          orElse: () => Effect.fail(unavailable("The worker did not boot.")),
        }),
        Effect.raceFirst(
          process.lost.pipe(
            Effect.andThen(Effect.fail(unavailable("The worker stopped booting."))),
          ),
        ),
        Effect.mapError((cause) => unavailable(cause.message)),
        Effect.tapError(() => noteFailure(undefined)),
      );
      const startedAt = yield* Clock.currentTimeMillis;
      yield* Queue.take(notices).pipe(
        Effect.flatMap((notice) =>
          process.client.Notify({ notice }).pipe(
            Effect.catch(() =>
              offerCoalescing(notices, {
                ...notice,
                touchedEntities: [],
                touchedKeys: [],
                fullInvalidation: true,
              }).pipe(Effect.andThen(Effect.logWarning("AnalyticsController.notify_failed"))),
            ),
          ),
        ),
        Effect.forever,
        Effect.forkScoped,
      );
      return process.lost.pipe(Effect.andThen(noteFailure(startedAt)));
    });

    return {
      attach,
      notify: (notice) => offerCoalescing(notices, analyticsNoticeOf(notice)),
    } satisfies AnalyticsController;
  });
