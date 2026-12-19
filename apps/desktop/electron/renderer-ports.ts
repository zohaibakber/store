import {
  REPLICA_PORTS_CHANNEL,
  type ReplicaPortsMessage,
  type WorkspaceToken,
} from "@store/contracts/replica";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import type { MessageChannelMain, MessagePortMain } from "electron";

import type { AnalyticsController } from "./analytics-supervisor";
import { pumpPorts } from "./port-pump";

const ATTACH_LIMIT = "10 seconds";

type AttachPort = (port: MessagePort) => Effect.Effect<void, unknown>;

type Worker = "writer" | "reader";

export type RendererPortsTarget = {
  readonly isDestroyed: () => boolean;
  readonly postMessage: (
    channel: string,
    message: ReplicaPortsMessage,
    transfer: Array<MessagePortMain>,
  ) => void;
};

export type RendererPorts = {
  readonly workerUp: (
    worker: Worker,
    attach: AttachPort,
  ) => Effect.Effect<void, never, Scope.Scope>;
};

export const makeRendererPorts = (options: {
  readonly target: RendererPortsTarget;
  readonly workspaceToken: WorkspaceToken;
  readonly channel: () => MessageChannelMain;
  readonly attachInsights: AnalyticsController["attach"];
}): Effect.Effect<RendererPorts, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const turn = yield* Semaphore.make(1);
    const generations = yield* Ref.make(0);
    const live = yield* Ref.make<Partial<Record<Worker, AttachPort>>>({});
    const attached = yield* Ref.make(Option.none<Scope.Closeable>());

    const ready = yield* Deferred.make<void>();
    const insightsGenerations = yield* Ref.make(0);

    const bridge = Effect.gen(function* () {
      const worker = new MessageChannel();
      const renderer = options.channel();
      yield* pumpPorts(renderer.port1, worker.port2);
      return { port: renderer.port2, worker: worker.port1 };
    });

    const post = (
      generation: number,
      roles: ReplicaPortsMessage["roles"],
      ports: Array<MessagePortMain>,
    ) =>
      Effect.try(() =>
        options.target.postMessage(
          REPLICA_PORTS_CHANNEL,
          {
            type: REPLICA_PORTS_CHANNEL,
            generation,
            workspaceToken: options.workspaceToken,
            roles,
          },
          ports,
        ),
      );

    const serveInsights = Effect.gen(function* () {
      if (options.target.isDestroyed()) return yield* Effect.never;
      const insights = yield* bridge;
      const lost = yield* options.attachInsights(insights.worker);
      const generation = yield* Ref.updateAndGet(insightsGenerations, (count) => count + 1);
      yield* post(generation, ["insights"], [insights.port]);
      yield* lost;
    }).pipe(
      Effect.scoped,
      Effect.tapError(() => Effect.logWarning("RendererPorts.insights_failed")),
      Effect.retry({
        schedule: Schedule.min([
          Schedule.exponential("500 millis"),
          Schedule.spaced("10 seconds"),
        ]).pipe(Schedule.jittered),
        times: 5,
      }),
      Effect.catch(() => Effect.sleep("30 seconds")),
      Effect.forever,
    );
    yield* Deferred.await(ready).pipe(Effect.andThen(serveInsights), Effect.forkScoped);

    const closeWorkerPorts = Ref.getAndSet(attached, Option.none()).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: (workers) => Scope.close(workers, Exit.void),
        }),
      ),
    );

    const attachOnce = Effect.gen(function* () {
      const { writer, reader } = yield* Ref.get(live);
      if (writer === undefined || reader === undefined || options.target.isDestroyed()) return;
      if (Option.isSome(yield* Ref.get(attached))) return;
      const workers = yield* Scope.fork(scope);
      const reads = yield* bridge.pipe(Scope.provide(workers));
      const store = yield* bridge.pipe(Scope.provide(workers));
      const generation = yield* Ref.updateAndGet(generations, (count) => count + 1);
      yield* Effect.all([reader(reads.worker), writer(store.worker)], {
        discard: true,
        concurrency: 2,
      }).pipe(
        Effect.timeout(ATTACH_LIMIT),
        Effect.andThen(post(generation, ["reads", "store"], [reads.port, store.port])),
        Effect.andThen(Ref.set(attached, Option.some(workers))),
        Effect.andThen(Deferred.succeed(ready, undefined)),
        Effect.onError(() =>
          Scope.close(workers, Exit.void).pipe(
            Effect.andThen(Effect.logWarning("RendererPorts.attach_failed")),
          ),
        ),
      );
    }).pipe(turn.withPermits(1));

    const attach = attachOnce.pipe(
      Effect.retry({
        schedule: Schedule.min([
          Schedule.exponential("250 millis"),
          Schedule.spaced("5 seconds"),
        ]).pipe(Schedule.jittered),
        times: 5,
      }),
      Effect.ignore,
    );

    return {
      workerUp: (worker, attachPort) =>
        Effect.acquireRelease(
          Ref.update(live, (current) => ({ ...current, [worker]: attachPort })),
          () =>
            Ref.update(live, ({ [worker]: _gone, ...rest }) => rest).pipe(
              Effect.andThen(turn.withPermits(1)(closeWorkerPorts)),
            ),
        ).pipe(Effect.andThen(Effect.forkIn(attach, scope)), Effect.asVoid),
    };
  });

export const noRendererPorts: RendererPorts = {
  workerUp: () => Effect.void,
};
