import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Metric from "effect/Metric";
import * as Option from "effect/Option";
import * as RpcMiddleware from "effect/rpc/RpcMiddleware";

const rpcRequestsTotal = Metric.counter("store_rpc_requests_total", {
  description: "Total desktop RPC requests handled, by group, method, and outcome.",
  incremental: true,
});

const rpcRequestDuration = Metric.timer("store_rpc_request_duration", {
  description: "Desktop RPC request duration.",
});

const outcomeOf = (exit: Exit.Exit<unknown, unknown>): string => {
  if (Exit.isSuccess(exit)) return "ok";
  if (Cause.hasInterruptsOnly(exit.cause)) return "interrupted";
  return Option.match(Cause.findErrorOption(exit.cause), {
    onNone: () => "defect",
    onSome: () => "error",
  });
};

export class RpcInstrumentation extends RpcMiddleware.Service<RpcInstrumentation>()(
  "@store/desktop/RpcInstrumentation",
) {}

export const layerRpcInstrumentation = (group: string) =>
  Layer.succeed(RpcInstrumentation)((effect, { rpc }) => {
    const method = rpc._tag;
    const measured = Effect.flatMap(Clock.monotonicTimeNanos, (startedAt) =>
      Effect.onExit(
        effect,
        Effect.fnUntraced(function* (exit: Exit.Exit<unknown, unknown>) {
          const duration = Duration.nanos((yield* Clock.monotonicTimeNanos) - startedAt);
          yield* Metric.update(
            Metric.withAttributes(rpcRequestDuration, { group, method }),
            duration,
          );
          yield* Metric.update(
            Metric.withAttributes(rpcRequestsTotal, {
              group,
              method,
              outcome: outcomeOf(exit),
            }),
            1,
          );
        }),
      ),
    );
    return Effect.currentParentSpan.pipe(
      Effect.option,
      Effect.flatMap((connection) =>
        measured.pipe(
          Effect.withSpan(`rpc.${group}.${method}`, {
            root: true,
            links: Option.match(connection, {
              onNone: () => [],
              onSome: (span) => [{ span, attributes: {} }],
            }),
            attributes: { "rpc.group": group, "rpc.method": method },
          }),
        ),
      ),
    );
  });
