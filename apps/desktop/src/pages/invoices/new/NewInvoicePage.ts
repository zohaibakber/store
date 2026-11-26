import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { Placeholder } from "@/components/Placeholder";
import { AppRoute } from "@/routes";

export const NewInvoicePage = Html.component({
  name: "NewInvoicePage",
  props: Schema.Struct({ route: AppRoute.subset(["NewInvoice"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Placeholder(h, h.props.route),
});
