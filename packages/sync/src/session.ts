import type { DeviceLabel, SyncProtocolError } from "@store/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import type * as Socket from "effect/socket/Socket";

import { SyncEngine } from "./engine";
import { makeLiveSocket, type LiveSocketHost } from "./live-socket";
import { ReplicaStore, type ReplicaStoreError } from "./replica/store";
import { defaultHttpPollPolicy, SyncScheduler, type SyncSchedulerPolicy } from "./scheduler";
import { SyncStateRef } from "./sync-state";
import type { SyncTransport } from "./transport";

export type OwnedLiveHost = Omit<LiveSocketHost, "replicaId">;

type OwnedHttpSyncOptions = {
  readonly live: OwnedLiveHost;
  readonly policy?: SyncSchedulerPolicy;
  readonly deviceLabel?: DeviceLabel | undefined;
};

const ownHttpSync = (
  options: OwnedHttpSyncOptions,
): Effect.Effect<
  SyncScheduler["Service"],
  ReplicaStoreError,
  ReplicaStore | SyncEngine | SyncScheduler | Socket.WebSocketConstructor | Scope.Scope
> =>
  Effect.gen(function* () {
    const store = yield* ReplicaStore;
    const engine = yield* SyncEngine;
    const inner = yield* SyncScheduler;
    const cursor = yield* store.readSyncCursor;
    const live = yield* makeLiveSocket(
      { ...options.live, replicaId: cursor.replicaId },
      {
        onFrame: (frame) =>
          engine.applyLiveFrame(frame).pipe(
            Effect.flatMap((outcome) =>
              outcome._tag === "pull" ? inner.wake("live", outcome.hint) : Effect.void,
            ),
            Effect.catch((error) =>
              Effect.logWarning("sync.live_frame_failed", error).pipe(
                Effect.andThen(inner.wake("live")),
              ),
            ),
          ),
        setConnected: inner.setLiveConnected,
        maxBytes: Effect.succeed(options.policy?.pullMaxBytes),
      },
    );
    const scheduler: SyncScheduler["Service"] = {
      ...inner,
      wake: (reason, hint) =>
        inner
          .wake(reason, hint)
          .pipe(
            Effect.andThen(reason === "focus" || reason === "reconnect" ? live.nudge : Effect.void),
          ),
    };
    yield* scheduler.setNetworkOwner(true);
    yield* Effect.addFinalizer(() => scheduler.setNetworkOwner(false));
    yield* scheduler.wake("startup");
    yield* engine.awaitRegistered.pipe(
      Effect.andThen(live.run),
      Effect.ensuring(inner.setLiveConnected(false)),
      Effect.forkScoped,
    );
    return scheduler;
  });

const engineOptions = (policy: SyncSchedulerPolicy | undefined, deviceLabel?: DeviceLabel) => ({
  digestVerificationIntervalMillis: policy?.digestVerificationIntervalMillis,
  pullMaxBytes: policy?.pullMaxBytes,
  deviceLabel,
});

export const layerOwnedHttpSync = (
  options: OwnedHttpSyncOptions,
): Layer.Layer<
  SyncEngine | SyncScheduler,
  SyncProtocolError | ReplicaStoreError,
  ReplicaStore | SyncTransport | SecureRandom.SecureRandom | Socket.WebSocketConstructor
> =>
  Layer.effect(SyncScheduler, ownHttpSync(options)).pipe(
    Layer.provide(SyncScheduler.layer(options.policy ?? defaultHttpPollPolicy)),
    Layer.provideMerge(SyncEngine.layer(engineOptions(options.policy, options.deviceLabel))),
    Layer.provide(Layer.fresh(SyncStateRef.layer)),
  );
