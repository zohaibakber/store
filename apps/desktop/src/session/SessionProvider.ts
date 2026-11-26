import { Html } from "@effect/ui/html";
import { WorkspaceSnapshot } from "@store/contracts";
import * as Schema from "effect/Schema";

import { DeviceWorkspace } from "./device-workspace";
import { accessOf, sessionOf } from "./WorkspaceSession";

export const SessionProvider = Html.component({
  name: "SessionProvider",
  props: Schema.Struct({ snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) }),
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    value: ({ props }) => sessionOf(props.snapshot, accessOf(props.device)),
  },
}).make({
  init: () => null,
  update: ($) => $.model,
});
