import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { Placeholder } from "@/components/Placeholder";
import { AppRoute } from "@/routes";

export const SuppliersPage = Html.component({
  name: "SuppliersPage",
  props: Schema.Struct({ route: AppRoute.subset(["Suppliers"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Placeholder(h, h.props.route),
});
