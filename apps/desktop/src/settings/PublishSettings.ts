import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import { OrganizationId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Icon } from "@/components/Icon";
import { fileRefusalMessage } from "@/host/file-refusal-copy";
import {
  PublishOffer,
  PublishProgress,
  type PublishOffer as PublishOfferRead,
} from "@/host/workspace-publish";
import { catalogContents } from "@/lib/catalog-counts";
import { ShellClient } from "@/platform/ShellClient";
import { ProductSummary } from "@/queries/ProductSummary";
import { SupplierCount } from "@/queries/SupplierCount";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";
import { PublishProgressBar } from "@/shell/PublishProgress";
import { Button } from "@/ui/Button";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ClearSaleDrafts } from "@/workspace/SaleDraftsProvider";

const MOVE_FAILED = "The move did not finish.";

const Phase = UiSchema.TaggedEnum({
  Idle: {},
  Moving: { progress: Schema.NullOr(PublishProgress) },
  Failed: { message: Schema.String },
});

const PublishSettingsMessage = UiSchema.TaggedEnum({
  CompletedLoadOffer: { offer: PublishOffer },
  CompletedDiscardOffer: { offer: PublishOffer },
  CompletedStartMove: {
    outcome: Schema.Union([
      Schema.TaggedStruct("published", {
        counts: Schema.Struct({
          products: Schema.Natural,
          sales: Schema.Natural,
          purchaseOrders: Schema.Natural,
        }),
      }),
      Schema.TaggedStruct("failed", { message: Schema.String }),
    ]),
  },
  ReceivedProgress: { progress: PublishProgress },
  ClickedMoveData: {},
  ClickedCancelElsewhere: {},
});

const NO_OFFER: PublishOfferRead = { _tag: "none" };

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationId);

class LoadOffer extends Command.Service<LoadOffer>()("settings/LoadPublishOffer", {
  args: { organizationId: Schema.String },
  success: PublishSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishOffer({ organizationId: id })),
            Effect.orElseSucceed(() => NO_OFFER),
            Effect.map((offer) => PublishSettingsMessage.CompletedLoadOffer({ offer })),
          ),
    ),
  );
}

class StartMove extends Command.Service<StartMove>()("settings/StartPublishMove", {
  args: { organizationId: Schema.String },
  success: PublishSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishStart({ organizationId: id })),
            Effect.match({
              onFailure: (failure) => ({
                _tag: "failed" as const,
                message:
                  failure._tag === "ReplicaFileRefused" ? fileRefusalMessage(failure) : MOVE_FAILED,
              }),
              onSuccess: (published) => published,
            }),
            Effect.map((outcome) => PublishSettingsMessage.CompletedStartMove({ outcome })),
          ),
    ),
  );
}

class DiscardOffer extends Command.Service<DiscardOffer>()("settings/DiscardPublishOffer", {
  args: { organizationId: Schema.String },
  success: PublishSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishDiscard({ organizationId: id })),
            Effect.orElseSucceed(() => NO_OFFER),
            Effect.map((offer) => PublishSettingsMessage.CompletedDiscardOffer({ offer })),
          ),
    ),
  );
}

const progressStream = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.PublishProgress().pipe(Stream.orDie)),
);

const PublishSettingsForNoDeps = Html.component({
  name: "PublishSettingsFor",
  props: Schema.Struct({ organization: Schema.Struct({ id: Schema.String, name: Schema.String }) }),
  model: Schema.Struct({ offer: PublishOffer, phase: Phase }),
  message: PublishSettingsMessage,
  reads: { session: SessionProvider },
  queries: {
    products: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) },
    suppliers: { query: SupplierCount, args: () => ({}) },
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ offer: NO_OFFER, phase: Phase.Idle() }).run(
      LoadOffer.make({ organizationId: $.props.organization.id }),
    ),
  update: ($, message) => {
    const organizationId = $.props.organization.id;
    const start = $.evolve({ phase: Phase.Moving({ progress: null }) }).run(
      StartMove.make({ organizationId }),
    );
    return PublishSettingsMessage.match(message, {
      CompletedLoadOffer: ({ offer }) =>
        offer._tag === "available" && offer.resuming && $.model.phase._tag === "Idle"
          ? $.evolve({ offer, phase: Phase.Moving({ progress: null }) }).run(
              StartMove.make({ organizationId }),
            )
          : $.evolve({ offer }),
      CompletedDiscardOffer: ({ offer }) => $.evolve({ offer }),
      ReceivedProgress: ({ progress }) =>
        $.model.phase._tag === "Moving" ? $.evolve({ phase: Phase.Moving({ progress }) }) : $.model,
      ClickedMoveData: () => ($.model.phase._tag === "Moving" ? $.model : start),
      ClickedCancelElsewhere: () =>
        $.model.phase._tag === "Moving" ? $.model : $.run(DiscardOffer.make({ organizationId })),
      CompletedStartMove: ({ outcome }) =>
        outcome._tag === "failed"
          ? $.evolve({ phase: Phase.Failed({ message: outcome.message }) })
          : $.evolve({ offer: NO_OFFER, phase: Phase.Idle() })
              .send(
                ToastProvider,
                Toast.success({
                  description: `${catalogContents(outcome.counts)} from this device now sync with ${$.props.organization.name}.`,
                  id: "publish-moved",
                  title: `Moved to ${$.props.organization.name}`,
                }),
              )
              .send(
                SessionProvider,
                SessionProviderRequests.RequestedWitnessLocalCatalog({ state: "empty" }),
              )
              .run(ClearSaleDrafts.make({ workspace: "local" })),
    });
  },
  subscriptions: ({ model }) => [
    model.phase._tag === "Moving" &&
      Subscription.make(
        "progress",
        progressStream.pipe(
          Stream.map((progress) => PublishSettingsMessage.ReceivedProgress({ progress })),
        ),
      ),
  ],
  view: (h, model) => {
    const { name } = h.props.organization;
    const { offer, phase } = model;
    const emptyHere =
      Option.getOrElse(
        Option.map(AsyncResult.value(h.queries.products), (read) => read.count),
        () => 1,
      ) === 0 && Option.getOrElse(AsyncResult.value(h.queries.suppliers), () => 1) === 0;
    const { snapshot } = h.reads.session;
    const destination = (organizationId: string) =>
      snapshot.status === "authenticated"
        ? (snapshot.organizations.find((other) => other.id === organizationId)?.name ??
          "another organization")
        : "another organization";
    const explanation = (): string | null => {
      if (phase._tag === "Moving") {
        return `Moving into ${name}. Keep Tabaaq open until it finishes.`;
      }
      if (phase._tag === "Failed") return phase.message;
      switch (offer._tag) {
        case "none":
          return null;
        case "available":
          return emptyHere || offer.resuming
            ? `The ${catalogContents(offer.counts)} saved on this device move into ${name} and sync from there. A copy stays on this device for 30 days.`
            : `${name} already has inventory, so the ${catalogContents(offer.counts)} on this device stay under This device. A device’s data can only move into an empty organization.`;
        case "elsewhere":
          return emptyHere
            ? `The ${catalogContents(offer.counts)} on this device are waiting to move to ${destination(offer.organizationId)}. Open ${destination(offer.organizationId)} to finish, or cancel that move to move them here instead. If that move already finished, the data stays there too.`
            : `${name} already has inventory, so the ${catalogContents(offer.counts)} on this device stay under This device. A device’s data can only move into an empty organization.`;
      }
    };
    const text = explanation();
    if (text === null) return h.div.class("contents");
    const occupied =
      phase._tag === "Idle" &&
      !emptyHere &&
      ((offer._tag === "available" && !offer.resuming) || offer._tag === "elsewhere");
    const elsewhere = phase._tag === "Idle" && offer._tag === "elsewhere" && emptyHere;
    return h.div.class("mb-3 flex items-center justify-between gap-4 border-b pb-3").children(
      h.div
        .class("flex min-w-0 flex-col gap-2")
        .children(
          h.div
            .class("min-w-0")
            .children(
              h.p.class("text-sm").children(`Move this device’s data to ${name}`),
              h.p
                .class(
                  "text-xs",
                  phase._tag === "Failed" ? "text-destructive" : "text-muted-foreground",
                )
                .children(text),
            ),
          phase._tag === "Moving" && PublishProgressBar(h, phase.progress),
        ),
      elsewhere
        ? Button(h, { size: "sm", variant: "outline" })
            .class("shrink-0")
            .on("click", PublishSettingsMessage.ClickedCancelElsewhere())
            .children("Cancel that move")
        : Button(h, { loading: phase._tag === "Moving", size: "sm", variant: "outline" })
            .class("shrink-0")
            .disabled(occupied || phase._tag === "Moving")
            .on("click", PublishSettingsMessage.ClickedMoveData())
            .children(
              Icon(h, CloudUploadIcon).attr("aria-hidden", "true"),
              phase._tag === "Failed" ? "Try again" : "Move data",
            ),
    );
  },
});

const PublishSettingsFor = PublishSettingsForNoDeps.pipe(
  Component.provide([
    LoadOffer.layer,
    StartMove.layer,
    DiscardOffer.layer,
    ProductSummary.layer,
    SupplierCount.layer,
  ]),
);

export const PublishSettings = Html.component({
  name: "PublishSettings",
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: SessionProvider },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { workspace, workspaces } = h.reads.session;
    if (
      workspace._tag !== "Organization" ||
      workspace.organization.role !== "owner" ||
      !workspaces.some((open) => open._tag === "Local")
    ) {
      return h.div.class("contents");
    }
    return PublishSettingsFor(h, {
      key: workspace.organization.id,
      props: { organization: workspace.organization },
    });
  },
});
