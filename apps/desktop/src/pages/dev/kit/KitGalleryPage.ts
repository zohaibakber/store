import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { AppRoute } from "@/routes";
import { OverlayGallery } from "@/ui/gallery/OverlayGallery";
import { StaticGallery } from "@/ui/gallery/StaticGallery";

export const KitGalleryPage = Html.component({
  name: "KitGalleryPage",
  props: Schema.Struct({ route: AppRoute.subset(["KitGallery"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.main
      .class("flex flex-col gap-10 p-6")
      .children(StaticGallery(h, { key: "static" }), OverlayGallery(h, { key: "overlays" })),
});
