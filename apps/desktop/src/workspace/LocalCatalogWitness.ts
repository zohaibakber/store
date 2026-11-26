import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { LocalCatalogReport } from "@/host/workspace-publish";
import { ShellClient } from "@/platform/ShellClient";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";

const LocalCatalogWitnessMessage = UiSchema.TaggedEnum({
  CompletedReadLocalCatalog: { report: LocalCatalogReport },
});

export class ReadLocalCatalog extends Command.Service<ReadLocalCatalog>()(
  "workspace/ReadLocalCatalog",
  { args: {}, success: LocalCatalogWitnessMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell.PublishLocalCatalog().pipe(
          Effect.orElseSucceed((): typeof LocalCatalogReport.Type => ({ _tag: "unknown" })),
          Effect.map((report) => LocalCatalogWitnessMessage.CompletedReadLocalCatalog({ report })),
        ),
    ),
  );
}

export const LocalCatalogWitness = Html.component({
  name: "LocalCatalogWitness",
  model: Schema.Null,
  message: LocalCatalogWitnessMessage,
  reads: { session: SessionProvider },
}).make({
  init: ($) => $.set(null).run(ReadLocalCatalog.make()),
  update: ($, { report }) =>
    report._tag === "unknown"
      ? $.model
      : $.send(
          SessionProvider,
          SessionProviderRequests.RequestedWitnessLocalCatalog({ state: report._tag }),
        ),
  view: (h) => h.span.class("hidden"),
});
