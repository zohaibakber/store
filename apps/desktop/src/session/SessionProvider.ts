import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { WorkspaceSnapshot } from "@store/contracts";
import * as Schema from "effect/Schema";

import { DeviceWorkspace } from "./device-workspace";
import { accessOf, sessionOf } from "./WorkspaceSession";

const SessionProviderMessage = UiSchema.TaggedEnum({
  RequestedSelectWorkspace: { active: DeviceWorkspace.fields.active },
  RequestedWitnessLocalCatalog: { state: DeviceWorkspace.fields.localCatalog },
});

export const SessionProviderEvents = UiSchema.TaggedEnum({
  RequestedSelectWorkspace: { active: DeviceWorkspace.fields.active },
  RequestedWitnessLocalCatalog: { state: DeviceWorkspace.fields.localCatalog },
});

export const SessionProvider = Html.component({
  name: "SessionProvider",
  props: Schema.Struct({ snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) }),
  model: Schema.Null,
  message: SessionProviderMessage,
  events: SessionProviderEvents,
  shares: {
    value: ({ props }) => sessionOf(props.snapshot, accessOf(props.device)),
    receives: ["RequestedSelectWorkspace", "RequestedWitnessLocalCatalog"],
  },
  restore: false,
}).make({
  init: () => null,
  update: ($, message) =>
    SessionProviderMessage.match(message, {
      RequestedSelectWorkspace: ({ active }) =>
        $.emit(SessionProviderEvents.RequestedSelectWorkspace({ active })),
      RequestedWitnessLocalCatalog: ({ state }) =>
        $.emit(SessionProviderEvents.RequestedWitnessLocalCatalog({ state })),
    }),
});

export const SessionProviderRequests = SessionProviderMessage;
