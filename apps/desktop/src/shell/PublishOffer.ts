import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Alert02Icon, CloudUploadIcon } from "@hugeicons/core-free-icons";
import { OrganizationId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Icon } from "@/components/Icon";
import { PublishOffer as PublishOfferRead, PublishProgress } from "@/host/workspace-publish";
import { catalogContents } from "@/lib/catalog-counts";
import { ShellClient } from "@/platform/ShellClient";
import { ProductSummary } from "@/queries/ProductSummary";
import { SupplierCount } from "@/queries/SupplierCount";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";
import { PublishProgressBar } from "@/shell/PublishProgress";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/ui/Alert";
import { Button } from "@/ui/Button";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ClearSaleDrafts } from "@/workspace/SaleDraftsProvider";

const DISMISSED_KEY = "store.publish-offer-dismissed";
const MAX_MESSAGE = "The move did not finish.";

const Phase = UiSchema.TaggedEnum({
  Idle: {},
  Moving: { progress: Schema.NullOr(PublishProgress) },
  Failed: { message: Schema.String },
});
type Phase = typeof Phase.Type;

export const PublishOfferEvents = UiSchema.TaggedEnum({
  ChangedMoving: { moving: Schema.Boolean },
});

const PublishOfferMessage = UiSchema.TaggedEnum({
  CompletedLoadPublishOffer: { offer: PublishOfferRead, dismissed: Schema.Array(Schema.String) },
  CompletedDiscardPublish: { offer: PublishOfferRead },
  CompletedStartPublish: {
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
  ReceivedPublishProgress: { progress: PublishProgress },
  ClickedMoveData: {},
  ClickedDismissOffer: {},
  ClickedCancelElsewhere: {},
});

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationId);

class LoadPublishOffer extends Command.Service<LoadPublishOffer>()("publish/LoadPublishOffer", {
  args: { organizationId: Schema.String },
  success: PublishOfferMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const shell = yield* ShellClient;
      const store = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        Schema.Array(Schema.String),
      );
      return ({ organizationId }) =>
        Effect.all({
          offer: decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishOffer({ organizationId: id })),
            Effect.orElseSucceed((): typeof PublishOfferRead.Type => ({ _tag: "none" })),
          ),
          dismissed: store.get(DISMISSED_KEY).pipe(
            Effect.map(Option.getOrElse((): ReadonlyArray<string> => [])),
            Effect.orElseSucceed((): ReadonlyArray<string> => []),
          ),
        }).pipe(Effect.map(PublishOfferMessage.CompletedLoadPublishOffer));
    }),
  );
}

class StartPublish extends Command.Service<StartPublish>()("publish/StartPublish", {
  args: { organizationId: Schema.String },
  success: PublishOfferMessage,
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
                message: Schema.is(Schema.Struct({ message: Schema.String }))(failure)
                  ? failure.message
                  : MAX_MESSAGE,
              }),
              onSuccess: (published) => published,
            }),
            Effect.map((outcome) => PublishOfferMessage.CompletedStartPublish({ outcome })),
          ),
    ),
  );
}

class DiscardPublish extends Command.Service<DiscardPublish>()("publish/DiscardPublish", {
  args: { organizationId: Schema.String },
  success: PublishOfferMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishDiscard({ organizationId: id })),
            Effect.orElseSucceed((): typeof PublishOfferRead.Type => ({ _tag: "none" })),
            Effect.map((offer) => PublishOfferMessage.CompletedDiscardPublish({ offer })),
          ),
    ),
  );
}

class SaveDismissedOffers extends Command.Service<SaveDismissedOffers>()(
  "publish/SaveDismissedOffers",
  { args: { dismissed: Schema.Array(Schema.String) } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        Schema.Array(Schema.String),
      );
      return ({ dismissed }) => Effect.ignore(store.set(DISMISSED_KEY, dismissed));
    }),
  );
}

const publishProgress = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.PublishProgress().pipe(Stream.orDie)),
);

export const PublishOfferNoDeps = Html.component({
  name: "PublishOffer",
  props: Schema.Struct({ organization: Schema.Struct({ id: Schema.String, name: Schema.String }) }),
  model: Schema.Struct({
    offer: Schema.NullOr(PublishOfferRead),
    phase: Phase,
    dismissed: Schema.Array(Schema.String),
  }),
  message: PublishOfferMessage,
  events: PublishOfferEvents,
  reads: { session: SessionProvider },
  queries: {
    products: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) },
    suppliers: { query: SupplierCount, args: () => ({}) },
  },
}).make({
  init: ($) =>
    $.set({ offer: null, phase: Phase.Idle(), dismissed: [] }).run(
      LoadPublishOffer.make({ organizationId: $.props.organization.id }),
    ),
  update: ($, message) => {
    const organizationId = $.props.organization.id;
    const start = $.evolve({ phase: Phase.Moving({ progress: null }) })
      .emit(PublishOfferEvents.ChangedMoving({ moving: true }))
      .run(StartPublish.make({ organizationId }));
    return PublishOfferMessage.match(message, {
      CompletedLoadPublishOffer: ({ dismissed, offer }) =>
        offer._tag === "available" && offer.resuming && $.model.phase._tag === "Idle"
          ? $.evolve({ dismissed, offer, phase: Phase.Moving({ progress: null }) })
              .emit(PublishOfferEvents.ChangedMoving({ moving: true }))
              .run(StartPublish.make({ organizationId }))
          : $.evolve({ dismissed, offer }),
      CompletedDiscardPublish: ({ offer }) => $.evolve({ offer }),
      ReceivedPublishProgress: ({ progress }) =>
        $.model.phase._tag === "Moving" ? $.evolve({ phase: Phase.Moving({ progress }) }) : $.model,
      ClickedMoveData: () => start,
      ClickedDismissOffer: () => {
        const dismissed = $.model.dismissed.includes(organizationId)
          ? $.model.dismissed
          : [...$.model.dismissed, organizationId];
        return $.evolve({ dismissed }).run(SaveDismissedOffers.make({ dismissed }));
      },
      ClickedCancelElsewhere: () =>
        $.model.phase._tag === "Moving" ? $.model : $.run(DiscardPublish.make({ organizationId })),
      CompletedStartPublish: ({ outcome }) =>
        outcome._tag === "failed"
          ? $.evolve({ phase: Phase.Failed({ message: outcome.message }) }).emit(
              PublishOfferEvents.ChangedMoving({ moving: false }),
            )
          : $.evolve({ offer: { _tag: "none" }, phase: Phase.Idle() })
              .emit(PublishOfferEvents.ChangedMoving({ moving: false }))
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
        publishProgress.pipe(
          Stream.map((progress) => PublishOfferMessage.ReceivedPublishProgress({ progress })),
        ),
      ),
  ],
  view: (h, model) => {
    const { name } = h.props.organization;
    const dismissed = model.dismissed.includes(h.props.organization.id);
    const wrap = () => h.div.class("px-4 pt-2");
    if (model.phase._tag === "Moving") {
      return wrap().children(
        Alert(h, { variant: "info" })
          .attr("aria-busy", "true")
          .children(
            Icon(h, CloudUploadIcon).attr("aria-hidden", "true"),
            AlertTitle(h).children(`Moving this device’s data to ${name}`),
            AlertDescription(h).children(PublishProgressBar(h, model.phase.progress)),
          ),
      );
    }
    if (model.phase._tag === "Failed") {
      return wrap().children(
        Alert(h, { variant: "error" }).children(
          Icon(h, Alert02Icon).attr("aria-hidden", "true"),
          AlertTitle(h).children(`The move to ${name} did not finish`),
          AlertDescription(h).children(model.phase.message),
          AlertAction(h).children(
            Button(h, { size: "xs", variant: "outline" })
              .on("click", PublishOfferMessage.ClickedMoveData())
              .children("Try again"),
          ),
        ),
      );
    }
    const offer = model.offer;
    if (offer === null || offer._tag === "none") return h.div.class("contents");
    const holdsNothing =
      AsyncResult.value(h.queries.products)
        .pipe(Option.map((read) => read.count))
        .pipe(Option.getOrElse(() => 1)) === 0 &&
      Option.getOrElse(AsyncResult.value(h.queries.suppliers), () => 1) === 0;
    if (offer._tag === "available") {
      if ((!holdsNothing && !offer.resuming) || offer.resuming || dismissed) {
        return h.div.class("contents");
      }
      return wrap().children(
        Alert(h, { variant: "info" }).children(
          Icon(h, CloudUploadIcon).attr("aria-hidden", "true"),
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
        Icon(h, Alert02Icon).attr("aria-hidden", "true"),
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
    LoadPublishOffer.layer,
    StartPublish.layer,
    DiscardPublish.layer,
    SaveDismissedOffers.layer,
    ProductSummary.layer,
    SupplierCount.layer,
  ]),
);
