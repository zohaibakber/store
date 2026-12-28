import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { catalogContents } from "@/lib/catalog-counts";
import { ProductSummary } from "@/queries/ProductSummary";
import { SupplierCount } from "@/queries/SupplierCount";
import { SessionProvider } from "@/session/SessionProvider";
import { SettingRow } from "@/settings/SettingRow";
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

export const PublishSettings = Html.component({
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
  update: {
    ClickedMoveData: ($) => $.send(PublishProvider, PublishProviderMessage.RequestedMoveData()),
    ClickedCancelElsewhere: ($) =>
      $.send(PublishProvider, PublishProviderMessage.RequestedCancelElsewhere()),
  },
  view: (h) => {
    const organization = publishTarget(h.reads.session);
    if (organization === null) return h.div.class("contents");
    const { name } = organization;
    const { offer, phase } = h.reads.publish;
    const emptyHere =
      Option.exists(AsyncResult.value(h.queries.products), (read) => read.count === 0) &&
      Option.exists(AsyncResult.value(h.queries.suppliers), (count) => count === 0);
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
    const moving = phase._tag === "Moving";
    return h.div.class("border-b").children(
      SettingRow(h, {
        title: `Move this device’s data to ${name}`,
        description: text,
        failed: phase._tag === "Failed",
        control: [
          elsewhere
            ? Button(h, { variant: "outline" })
                .on("click", PublishSettingsMessage.ClickedCancelElsewhere())
                .children("Cancel that move")
            : Button(h, { loading: moving, variant: "outline" })
                .disabled(occupied || moving)
                .on("click", PublishSettingsMessage.ClickedMoveData())
                .children(
                  Icon(h, CloudUploadIcon),
                  phase._tag === "Failed" ? "Try again" : "Move data",
                ),
        ],
      }),
      phase._tag === "Moving" &&
        h.div.class("px-4 pb-3").children(PublishProgressBar(h, phase.progress)),
    );
  },
});
