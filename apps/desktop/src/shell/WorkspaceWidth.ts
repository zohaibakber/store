import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

// Use the shell's existing media query on the page's first render.
export const WorkspaceWidth = Html.component({
  name: "WorkspaceWidth",
  props: Schema.Struct({ narrow: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
  shares: { schema: Schema.Boolean, value: ({ props }) => props.narrow },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
});
