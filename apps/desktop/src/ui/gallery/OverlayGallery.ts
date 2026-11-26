import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

export const OverlayGallery = Html.component({
  name: "OverlayGallery",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => h.section.attr("data-gallery", "overlay").children(h.h2("Overlay")),
});
