import * as Schema from "effect/Schema";
import { Head, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { titleOf } from "@/domain/RouteMeta";
import { AppRoute } from "@/routes";

const Message = UiSchema.TaggedEnum({ Activated: {}, Deactivated: { wasDefault: Schema.Boolean } });

// Keep the host nodes of visited, clean lists. A draft, overlay or non-default
// URL leaves the ordinary unmount boundary intact when navigating away.
export const PagePanel = Html.component({
  name: "PagePanel",
  props: Schema.Struct({ route: Schema.NullOr(AppRoute) }),
  model: Schema.Struct({ mounted: Schema.Boolean }),
  message: Message,
  shares: {
    value: ({ props }) => props.route !== null,
    schema: Schema.Boolean,
    collects: { schema: Schema.Boolean },
  },
  restore: false,
}).make({
  init: ($) => ({ mounted: $.props.route !== null }),
  onPropsChange: ({ route }, previous) => {
    if (previous.route === null) return route === null ? undefined : Message.Activated();
    if (route !== null) return undefined;
    return Message.Deactivated({
      wasDefault: AppRoute.print(previous.route) === AppRoute.printPath(previous.route),
    });
  },
  update: {
    Activated: ($) => $.evolve({ mounted: true }),
    Deactivated: ($, { wasDefault }) =>
      $.evolve({ mounted: wasDefault && !$.collected.some(Boolean) }),
  },
  head: ({ props }) => (props.route === null ? [] : [Head.title(titleOf(props.route))]),
  parts: (_, model) => ({ mounted: model.mounted }),
});

const ShortcutEvents = UiSchema.TaggedEnum({ PressedSlash: {} });

export const PageSearchShortcut = Html.component({
  name: "PageSearchShortcut",
  model: Schema.Null,
  message: ShortcutEvents,
  events: ShortcutEvents,
  restore: false,
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  subscriptions: () => [
    HtmlSubscription.shortcuts([{ key: "/", message: ShortcutEvents.PressedSlash() }]),
  ],
  view: (h) => h.span.class("hidden"),
});
