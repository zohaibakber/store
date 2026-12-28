import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";

const BackButtonMessage = UiSchema.TaggedEnum({ ClickedBack: {} });

/** Returns to the previous page, or to `parent` when this is the first one. */
export const BackButton = Html.component({
  name: "BackButton",
  props: Schema.Struct({ parent: AppRoute }),
  model: Schema.Null,
  message: BackButtonMessage,
  restore: false,
}).make({
  init: () => null,
  update: ($) =>
    $.run(
      (window.navigation.canGoBack
        ? Router.Back.make()
        : Router.push(AppRoute, $.props.parent)
      ).pipe(Command.asNoop),
    ),
  view: (h) =>
    Button(h, { size: "icon", variant: "ghost" })
      .attrs({ "aria-label": "Back", "aria-keyshortcuts": "Alt+ArrowLeft", title: "Back" })
      .on("click", BackButtonMessage.ClickedBack())
      .children(Icon(h, ArrowLeft02Icon)),
});
