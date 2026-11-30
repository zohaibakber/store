import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { catalogContents } from "@/lib/catalog-counts";
import { ProductSummary } from "@/queries/ProductSummary";
import { SupplierCount } from "@/queries/SupplierCount";
import { SessionProvider } from "@/session/SessionProvider";
import { PublishProgressBar } from "@/shell/PublishProgress";
import { Button } from "@/ui/Button";
import {
  PublishProvider,
  PublishProviderMessage,
  publishTarget,
} from "@/workspace/PublishProvider";

const PublishSettingsMessage = UiSchema.TaggedEnum({
  ClickedMoveData: {},
  ClickedCancelElsewhere: {},
});

export const PublishSettingsNoDeps = Html.component({
  name: "PublishSettings",
  model: Schema.Null,
  message: PublishSettingsMessage,
  reads: { publish: PublishProvider, session: SessionProvider },
  queries: {
    products: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) },
    suppliers: { query: SupplierCount, args: () => ({}) },
  },
  restore: false,
}).make({
  init: () => null,
  update: ($, message) =>
    PublishSettingsMessage.match(message, {
      ClickedMoveData: () => $.send(PublishProvider, PublishProviderMessage.RequestedMoveData()),
      ClickedCancelElsewhere: () =>
        $.send(PublishProvider, PublishProviderMessage.RequestedCancelElsewhere()),
    }),
  view: (h) => {
    const organization = publishTarget(h.reads.session);
    if (organization === null) return h.div.class("contents");
    const { name } = organization;
    const { offer, phase } = h.reads.publish;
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

export const PublishSettings = PublishSettingsNoDeps.pipe(
  Component.provide([ProductSummary.layer, SupplierCount.layer]),
);
