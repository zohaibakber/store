import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LocalCatalogReport } from "@/host/workspace-publish";
import { ShellClient } from "@/platform/ShellClient";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";

const LocalCatalogWitnessMessage = UiSchema.TaggedEnum({
  CompletedReadLocalCatalog: { report: LocalCatalogReport },
});

class ReadLocalCatalog extends Command.Service<ReadLocalCatalog>()("workspace/ReadLocalCatalog", {
  success: LocalCatalogWitnessMessage,
}) {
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

const LocalCatalogWitnessNoDeps = Html.component({
  name: "LocalCatalogWitness",
  model: Schema.Null,
  message: LocalCatalogWitnessMessage,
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

export const LocalCatalogWitness = LocalCatalogWitnessNoDeps.pipe(
  Component.provide(ReadLocalCatalog.layer),
);
