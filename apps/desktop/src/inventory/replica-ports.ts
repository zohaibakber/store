import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import {
  InventoryStore,
  ReplicaPortsMessage,
  type ReplicaUnavailableReason,
  type WorkerPhase,
  type WorkspaceState,
} from "@store/contracts/replica";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as RcMap from "effect/RcMap";
import type * as Rpc from "effect/rpc/Rpc";
import * as RpcClient from "effect/rpc/RpcClient";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

export type ForwardedPorts = {
  readonly message: ReplicaPortsMessage;
  readonly ports: ReadonlyArray<MessagePort>;
};

const decodePortsMessage = Schema.decodeUnknownOption(ReplicaPortsMessage);

export const forwardedPorts = (source: Window): Stream.Stream<ForwardedPorts> =>
  Stream.fromEventListener<MessageEvent>(source, "message").pipe(
    Stream.filter((event) => event.source === source),
    Stream.flatMap((event) =>
      Option.match(decodePortsMessage(event.data), {
        onNone: () => Stream.empty,
        onSome: (message) => Stream.succeed({ message, ports: event.ports }),
      }),
    ),
  );

export type Client<Rpcs extends Rpc.Any> = RpcClient.RpcClient.Flat<Rpcs, RpcClientError>;

const CLIENT_LINGER = "10 seconds";

export class WorkerPort extends Context.Service<WorkerPort, Option.Option<MessagePort>>()(
  "@store/desktop/WorkerPort",
) {}

export const lingeringClients = Effect.fnUntraced(function* <Rpcs extends Rpc.Any>(
  group: RpcGroup.RpcGroup<Rpcs>,
) {
  const clients = yield* RcMap.make({
    lookup: (port: MessagePort) =>
      Layer.build(
        RpcClient.layerProtocolWorker({ size: 1, concurrency: 16 }).pipe(
          Layer.provide(BrowserWorker.layer(() => port)),
        ),
      ).pipe(
        Effect.flatMap((protocol) =>
          RpcClient.make(group, { flatten: true }).pipe(Effect.provideContext(protocol)),
        ),
        Effect.orDie,
      ),
    idleTimeToLive: CLIENT_LINGER,
  });
  return WorkerPort.use(
    Option.match({
      onNone: () => Effect.never,
      onSome: (port) => RcMap.get(clients, port),
    }),
  );
});

type StoreRpcs = RpcGroup.Rpcs<typeof InventoryStore>;

export type StoreClient = Client<StoreRpcs>;

export const unavailableReason = (
  generation: Option.Option<number>,
  workspace: Option.Option<WorkspaceState>,
): Option.Option<ReplicaUnavailableReason> => {
  const phases = Option.match(workspace, {
    onNone: (): ReadonlyArray<WorkerPhase> => [],
    onSome: (state) => [state.writer, state.reader],
  });
  if (phases.includes("exhausted")) return Option.some("exhausted");
  if (phases.includes("unavailable")) return Option.some("closed");
  if (phases.includes("recovering") || phases.includes("starting") || Option.isNone(generation)) {
    return Option.some("restarting");
  }
  return Option.none();
};
