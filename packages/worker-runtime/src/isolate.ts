import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

class MissingWorkerRuntimeContext extends Schema.TaggedError<MissingWorkerRuntimeContext>()(
  "MissingWorkerRuntimeContext",
  { message: Schema.String },
) {}

export const buildOncePerIsolate = Effect.fnUntraced(function* <A, E, R>(
  build: Effect.Effect<A, E, R | Scope.Scope>,
  isolateServices: Context.Context<R>,
) {
  const isolateScope = yield* Scope.make();
  return yield* build.pipe(
    Scope.provide(isolateScope),
    Effect.onError((cause) => Scope.close(isolateScope, Exit.failCause(cause))),
    Effect.updateContext<never, R>(() => isolateServices),
  );
});

export const workerRuntimeServices = Effect.gen(function* () {
  const runtime = yield* Effect.serviceOption(RuntimeContext);
  if (Option.isNone(runtime)) {
    return yield* Effect.die(
      new MissingWorkerRuntimeContext({
        message: "Alchemy did not provide the Worker RuntimeContext.",
      }),
    );
  }
  const services = Context.make(RuntimeContext, runtime.value);
  return Option.match(yield* Effect.serviceOption(Cloudflare.Workers.WorkerEnvironment), {
    onNone: () => services,
    onSome: (environment) =>
      Context.add(services, Cloudflare.Workers.WorkerEnvironment, environment),
  });
});
