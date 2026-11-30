import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { AppRoute } from "@/routes";
import { NotFound } from "@/shell/NotFound";

export const KitGalleryPage = Html.component({
  name: "KitGalleryPage",
  props: Schema.Struct({ route: AppRoute.subset(["KitGallery"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => NotFound(h),
});
