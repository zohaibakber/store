import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Router } from "effect/ui";

export class PrefetchHref extends Command.Service<PrefetchHref>()("router/PrefetchHref", {
  args: { href: Schema.String },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ href }) =>
          router.intent(href),
    ),
  );
}
