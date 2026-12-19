import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as RpcClient from "effect/rpc/RpcClient";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { SHELL_PORT_CHANNEL, type ShellPortBridge } from "@/host/shell-port-channels";
import { ShellRpcs } from "@/host/shell-rpcs";

declare global {
  interface Window {
    shellPort?: ShellPortBridge;
  }
}

class ShellBridgeMissing extends Schema.TaggedError<ShellBridgeMissing>()(
  "ShellBridgeMissing",
  {},
) {}

const ShellPortMessage = Schema.Struct({
  type: Schema.Literal(SHELL_PORT_CHANNEL),
});
const decodeShellPortMessage = Schema.decodeUnknownOption(ShellPortMessage);

const shellPort = Effect.suspend(() => {
  const bridge = window.shellPort;
  if (!bridge) return Effect.die(new ShellBridgeMissing());
  return Effect.callback<MessagePort>((resume) => {
    const onMessage = (event: MessageEvent) => {
      const [port] = event.ports;
      if (event.source !== window || Option.isNone(decodeShellPortMessage(event.data)) || !port) {
        return;
      }
      window.removeEventListener("message", onMessage);
      resume(Effect.succeed(port));
    };
    window.addEventListener("message", onMessage);
    bridge.connect();
    return Effect.sync(() => window.removeEventListener("message", onMessage));
  });
});

const protocol = Layer.unwrap(
  Effect.map(shellPort, (port) =>
    RpcClient.layerProtocolWorker({ size: 1, concurrency: 16 }).pipe(
      Layer.provide(BrowserWorker.layer(() => port)),
    ),
  ),
);

export class ShellClient extends Context.Service<
  ShellClient,
  RpcClient.RpcClient<RpcGroup.Rpcs<typeof ShellRpcs>, RpcClientError>
>()("@store/desktop/ShellClient") {
  static readonly layer = Layer.effect(ShellClient, RpcClient.make(ShellRpcs)).pipe(
    Layer.provide(protocol),
  );

  static readonly stream = <A, E>(
    pick: (shell: ShellClient["Service"]) => Stream.Stream<A, E>,
  ): Stream.Stream<A, never, ShellClient> =>
    Stream.unwrap(Effect.map(ShellClient, (shell) => pick(shell).pipe(Stream.orDie)));
}
