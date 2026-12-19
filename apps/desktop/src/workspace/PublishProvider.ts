import { OrganizationId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { fileRefusalMessage } from "@/host/file-refusal-copy";
import { PublishOffer, PublishProgress } from "@/host/workspace-publish";
import { catalogContents } from "@/lib/catalog-counts";
import { ShellClient } from "@/platform/ShellClient";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";
import type { WorkspaceSession } from "@/session/WorkspaceSession";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ClearSaleDrafts } from "@/workspace/SaleDraftsProvider";

const MOVE_FAILED = "The move did not finish.";

const PublishPhase = UiSchema.TaggedEnum({
  Idle: {},
  Moving: { progress: Schema.NullOr(PublishProgress) },
  Failed: { message: Schema.String },
});

const PublishState = Schema.Struct({ offer: PublishOffer, phase: PublishPhase });
type PublishState = typeof PublishState.Type;

export const PublishProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadPublishOffer: { offer: PublishOffer },
  CompletedDiscardPublishOffer: { offer: PublishOffer },
  CompletedStartPublishMove: {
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
  RequestedMoveData: {},
  RequestedCancelElsewhere: {},
});

const NO_OFFER: typeof PublishOffer.Type = { _tag: "none" };

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationId);

class LoadPublishOffer extends Command.Service<LoadPublishOffer>()("workspace/LoadPublishOffer", {
  args: { organizationId: Schema.String },
  success: PublishProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishOffer({ organizationId: id })),
            Effect.orElseSucceed(() => NO_OFFER),
            Effect.map((offer) => PublishProviderMessage.CompletedLoadPublishOffer({ offer })),
          ),
    ),
  );
}

class StartPublishMove extends Command.Service<StartPublishMove>()("workspace/StartPublishMove", {
  args: { organizationId: Schema.String },
  success: PublishProviderMessage,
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
            Effect.map((outcome) => PublishProviderMessage.CompletedStartPublishMove({ outcome })),
          ),
    ),
  );
}

class DiscardPublishOffer extends Command.Service<DiscardPublishOffer>()(
  "workspace/DiscardPublishOffer",
  {
    args: { organizationId: Schema.String },
    success: PublishProviderMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ organizationId }) =>
          decodeOrganizationId(organizationId).pipe(
            Effect.flatMap((id) => shell.PublishDiscard({ organizationId: id })),
            Effect.orElseSucceed(() => NO_OFFER),
            Effect.map((offer) => PublishProviderMessage.CompletedDiscardPublishOffer({ offer })),
          ),
    ),
  );
}

const progressStream = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.PublishProgress().pipe(Stream.orDie)),
);

export const publishTarget = (session: WorkspaceSession) =>
  session.workspace._tag === "Organization" &&
  session.workspace.organization.role === "owner" &&
  session.workspaces.some((open) => open._tag === "Local")
    ? session.workspace.organization
    : null;

export const isMoving = (state: PublishState) => state.phase._tag === "Moving";

export const PublishProvider = Html.component({
  name: "PublishProvider",
  props: Schema.Struct({
    organization: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
  }),
  model: PublishState,
  message: PublishProviderMessage,
  shares: {
    value: ({ model }) => model,
    schema: PublishState,
    receives: ["RequestedMoveData", "RequestedCancelElsewhere"],
  },
  restore: false,
}).make({
  init: ($) => {
    const idle = $.set({ offer: NO_OFFER, phase: PublishPhase.Idle() });
    return $.props.organization === null
      ? idle
      : idle.run(LoadPublishOffer.make({ organizationId: $.props.organization.id }));
  },
  update: ($, message) => {
    const organization = $.props.organization;
    if (organization === null) return $.model;
    const organizationId = organization.id;
    const start = $.evolve({ phase: PublishPhase.Moving({ progress: null }) }).run(
      StartPublishMove.make({ organizationId }),
    );
    return PublishProviderMessage.match(message, {
      CompletedLoadPublishOffer: ({ offer }) =>
        offer._tag === "available" && offer.resuming && $.model.phase._tag === "Idle"
          ? $.evolve({ offer, phase: PublishPhase.Moving({ progress: null }) }).run(
              StartPublishMove.make({ organizationId }),
            )
          : $.evolve({ offer }),
      CompletedDiscardPublishOffer: ({ offer }) => $.evolve({ offer }),
      ReceivedProgress: ({ progress }) =>
        $.model.phase._tag === "Moving"
          ? $.evolve({ phase: PublishPhase.Moving({ progress }) })
          : $.model,
      RequestedMoveData: () => ($.model.phase._tag === "Moving" ? $.model : start),
      RequestedCancelElsewhere: () =>
        $.model.phase._tag === "Moving"
          ? $.model
          : $.run(DiscardPublishOffer.make({ organizationId })),
      CompletedStartPublishMove: ({ outcome }) =>
        outcome._tag === "failed"
          ? $.evolve({ phase: PublishPhase.Failed({ message: outcome.message }) })
          : $.evolve({ offer: NO_OFFER, phase: PublishPhase.Idle() })
              .send(
                ToastProvider,
                Toast.success({
                  description: `${catalogContents(outcome.counts)} from this device now sync with ${organization.name}.`,
                  id: "publish-moved",
                  title: `Moved to ${organization.name}`,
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
          Stream.map((progress) => PublishProviderMessage.ReceivedProgress({ progress })),
        ),
      ),
  ],
});

export const PublishCommands = [
  LoadPublishOffer.layer,
  StartPublishMove.layer,
  DiscardPublishOffer.layer,
] as const;
