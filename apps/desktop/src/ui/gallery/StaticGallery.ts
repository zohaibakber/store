import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

export const StaticGallery = Html.component({
  name: "StaticGallery",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.section.attr("data-gallery", "static").children(h.h2("Static")),
});
