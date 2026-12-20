import { ArrowLeft02Icon, ArrowRight02Icon } from "@hugeicons/core-free-icons";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";

const NavHistoryMessage = UiSchema.TaggedEnum({
  ChangedHistory: { canGoBack: Schema.Boolean, canGoForward: Schema.Boolean },
  ClickedGoBack: {},
  ClickedGoForward: {},
});

const historyChanges = Stream.unwrap(
  Effect.map(Router.Router, (router) =>
    router.changes.pipe(
      Stream.map(() => undefined),
      Stream.prepend([undefined]),
    ),
  ),
);

export const NavHistory = Html.component({
  name: "NavHistory",
  model: Schema.Struct({ canGoBack: Schema.Boolean, canGoForward: Schema.Boolean }),
  message: NavHistoryMessage,
  restore: false,
}).make({
  init: () => ({ canGoBack: false, canGoForward: false }),
  update: {
    ChangedHistory: ($, { canGoBack, canGoForward }) => $.evolve({ canGoBack, canGoForward }),
    ClickedGoBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
    ClickedGoForward: ($) => $.run(Router.Forward.make().pipe(Command.asNoop)),
  },
  subscriptions: () => [
    Subscription.make(
      "history",
      historyChanges.pipe(
        Stream.map(() =>
          NavHistoryMessage.ChangedHistory({
            canGoBack: window.navigation.canGoBack,
            canGoForward: window.navigation.canGoForward,
          }),
        ),
        Stream.changesWith(
          (a, b) => a.canGoBack === b.canGoBack && a.canGoForward === b.canGoForward,
        ),
      ),
    ),
  ],
  view: (h, model) =>
    h.div
      .class("flex items-center gap-0.5")
      .children(
        Button(h, { size: "icon-sm", variant: "ghost" })
          .attr("aria-label", "Go back")
          .disabled(!model.canGoBack)
          .on("click", NavHistoryMessage.ClickedGoBack())
          .children(Icon(h, ArrowLeft02Icon)),
        Button(h, { size: "icon-sm", variant: "ghost" })
          .attr("aria-label", "Go forward")
          .disabled(!model.canGoForward)
          .on("click", NavHistoryMessage.ClickedGoForward())
          .children(Icon(h, ArrowRight02Icon)),
      ),
});
