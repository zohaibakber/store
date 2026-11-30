import { Head } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { titleOf } from "@/domain/RouteMeta";
import { AppRoute } from "@/routes";
import { SectionRedirect } from "@/settings/SettingsLayout";

export const SettingsPage = Html.component({
  name: "SettingsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Settings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h) => SectionRedirect(h, { key: "redirect" }),
});
