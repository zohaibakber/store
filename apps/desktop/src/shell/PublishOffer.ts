import { Alert02Icon, CloudUploadIcon } from "@hugeicons/core-free-icons";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { catalogContents } from "@/lib/catalog-counts";
import { schemaStore } from "@/lib/kv";
import { ProductSummary } from "@/queries/ProductSummary";
import { SupplierCount } from "@/queries/SupplierCount";
import { SessionProvider } from "@/session/SessionProvider";
import { PublishProgressBar } from "@/shell/PublishProgress";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/ui/Alert";
import { Button } from "@/ui/Button";
import { PublishProvider, PublishProviderMessage } from "@/workspace/PublishProvider";

const DISMISSED_KEY = "store.publish-offer-dismissed";
const DismissedIds = Schema.Array(Schema.String);
const PublishOfferMessage = UiSchema.TaggedEnum({
  CompletedLoadDismissed: { dismissed: DismissedIds },
  ClickedMoveData: {},
  ClickedDismissOffer: {},
  ClickedCancelElsewhere: {},
});

class LoadDismissedOffers extends Command.Service<LoadDismissedOffers>()(
  "publish/LoadDismissedOffers",
  { success: PublishOfferMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(DismissedIds),
      (store) => () =>
        store
          .readOr(DISMISSED_KEY, [])
          .pipe(
            Effect.map((dismissed) => PublishOfferMessage.CompletedLoadDismissed({ dismissed })),
          ),
    ),
  );
}

class SaveDismissedOffers extends Command.Service<SaveDismissedOffers>()(
  "publish/SaveDismissedOffers",
  { args: { dismissed: DismissedIds } },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(DismissedIds),
      (store) =>
        ({ dismissed }) =>
          store.write(DISMISSED_KEY, dismissed),
    ),
  );
}

export const PublishOfferNoDeps = Html.component({
  name: "PublishOffer",
  props: Schema.Struct({ organization: Schema.Struct({ id: Schema.String, name: Schema.String }) }),
  model: Schema.Struct({ dismissed: Schema.Array(Schema.String) }),
  message: PublishOfferMessage,
  reads: { publish: PublishProvider, session: SessionProvider },
  queries: {
    products: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) },
    suppliers: { query: SupplierCount, args: () => ({}) },
  },
}).make({
  init: ($) => $.set({ dismissed: [] }).run(LoadDismissedOffers.make()),
  update: {
    CompletedLoadDismissed: ($, { dismissed }) => $.evolve({ dismissed }),
    ClickedMoveData: ($) => $.send(PublishProvider, PublishProviderMessage.RequestedMoveData()),
    ClickedCancelElsewhere: ($) =>
      $.send(PublishProvider, PublishProviderMessage.RequestedCancelElsewhere()),
    ClickedDismissOffer: ($) => {
      const id = $.props.organization.id;
      const dismissed = $.model.dismissed.includes(id)
        ? $.model.dismissed
        : [...$.model.dismissed, id];
      return $.evolve({ dismissed }).run(SaveDismissedOffers.make({ dismissed }));
    },
  },
  view: (h, model) => {
    const { name } = h.props.organization;
    const { offer, phase } = h.reads.publish;
    const dismissed = model.dismissed.includes(h.props.organization.id);
    const wrap = () => h.div.class("px-4 pt-2");
    if (phase._tag === "Moving") {
      return wrap().children(
        Alert(h, { variant: "info" })
          .attr("aria-busy", "true")
          .children(
            Icon(h, CloudUploadIcon),
            AlertTitle(h).children(`Moving this device’s data to ${name}`),
            AlertDescription(h).children(PublishProgressBar(h, phase.progress)),
          ),
      );
    }
    if (phase._tag === "Failed") {
      return wrap().children(
        Alert(h, { variant: "error" }).children(
          Icon(h, Alert02Icon),
          AlertTitle(h).children(`The move to ${name} did not finish`),
          AlertDescription(h).children(phase.message),
          AlertAction(h).children(
            Button(h, { size: "xs", variant: "outline" })
              .on("click", PublishOfferMessage.ClickedMoveData())
              .children("Try again"),
          ),
        ),
      );
    }
    if (offer._tag === "none") return h.div.class("contents");
    const holdsNothing =
      Option.exists(AsyncResult.value(h.queries.products), (read) => read.count === 0) &&
      Option.exists(AsyncResult.value(h.queries.suppliers), (count) => count === 0);
    if (offer._tag === "available") {
      if (!holdsNothing || offer.resuming || dismissed) {
        return h.div.class("contents");
      }
      return wrap().children(
        Alert(h, { variant: "info" }).children(
          Icon(h, CloudUploadIcon),
          AlertTitle(h).children(`Move this device’s data to ${name}?`),
          AlertDescription(h).children(
            `The ${catalogContents(offer.counts)} saved on this device move into ${name} and sync from there. A copy stays on this device for 30 days.`,
          ),
          AlertAction(h).children(
            Button(h, { size: "xs", variant: "ghost" })
              .on("click", PublishOfferMessage.ClickedDismissOffer())
              .children("Not now"),
            Button(h, { size: "xs" })
              .on("click", PublishOfferMessage.ClickedMoveData())
              .children("Move data"),
          ),
        ),
      );
    }
    if (!holdsNothing || dismissed) return h.div.class("contents");
    const destination =
      h.reads.session.snapshot.status === "authenticated"
        ? (h.reads.session.snapshot.organizations.find((other) => other.id === offer.organizationId)
            ?.name ?? "another organization")
        : "another organization";
    return wrap().children(
      Alert(h, { variant: "warning" }).children(
        Icon(h, Alert02Icon),
        AlertTitle(h).children(`This device’s data is waiting to move to ${destination}`),
        AlertDescription(h).children(
          `Open ${destination} to finish that move, or cancel it to move the ${catalogContents(offer.counts)} here instead. If that move already finished, the data stays there too.`,
        ),
        AlertAction(h).children(
          Button(h, { size: "xs", variant: "ghost" })
            .on("click", PublishOfferMessage.ClickedDismissOffer())
            .children("Not now"),
          Button(h, { size: "xs", variant: "outline" })
            .on("click", PublishOfferMessage.ClickedCancelElsewhere())
            .children("Cancel that move"),
        ),
      ),
    );
  },
});

export const PublishOffer = PublishOfferNoDeps.pipe(
  Component.provide([
    LoadDismissedOffers.layer,
    SaveDismissedOffers.layer,
    ProductSummary.layer,
    SupplierCount.layer,
  ]),
);
