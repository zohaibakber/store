import {
  REPLICA_PORTS_CHANNEL,
  type ReplicaPortsMessage,
  type WorkspaceToken,
} from "@store/contracts/replica";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import type * as Scope from "effect/Scope";
import * as SynchronizedRef from "effect/SynchronizedRef";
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
    const connection = yield* FiberHandle.make<void, never>();
    const generations = yield* Ref.make(0);
    const live = yield* SynchronizedRef.make<Partial<Record<Worker, AttachPort>>>({});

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

    const attach = Effect.fnUntraced(
      function* (writer: AttachPort, reader: AttachPort) {
        if (options.target.isDestroyed()) return;
        const reads = yield* bridge;
        const store = yield* bridge;
        const generation = yield* Ref.updateAndGet(generations, (count) => count + 1);
        yield* Effect.all([reader(reads.worker), writer(store.worker)], {
          discard: true,
          concurrency: 2,
        }).pipe(Effect.timeout(ATTACH_LIMIT));
        yield* post(generation, ["reads", "store"], [reads.port, store.port]);
        yield* Deferred.succeed(ready, undefined);
        yield* Effect.never;
      },
      Effect.scoped,
      Effect.tapError(() => Effect.logWarning("RendererPorts.attach_failed")),
      Effect.retry({
        schedule: Schedule.min([
          Schedule.exponential("250 millis"),
          Schedule.spaced("5 seconds"),
        ]).pipe(Schedule.jittered),
        times: 5,
      }),
      Effect.ignore(),
    );

    return {
      workerUp: (worker, attachPort) =>
        Effect.acquireRelease(
          SynchronizedRef.updateEffect(live, (current) => {
            const next = { ...current, [worker]: attachPort };
            const { writer, reader } = next;
            if (writer === undefined || reader === undefined) return Effect.succeed(next);
            return FiberHandle.clear(connection).pipe(
              Effect.andThen(
                FiberHandle.run(connection, attach(writer, reader), { startImmediately: false }),
              ),
              Effect.as(next),
            );
          }),
          () =>
            SynchronizedRef.updateEffect(live, ({ [worker]: active, ...rest }) =>
              active === attachPort
                ? Effect.as(FiberHandle.clear(connection), rest)
                : Effect.succeed({ ...rest, [worker]: active }),
            ),
        ),
    };
  });

export const noRendererPorts: RendererPorts = {
  workerUp: () => Effect.void,
};
