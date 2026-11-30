import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Search01Icon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import {
  CommandMenuProvider,
  CommandMenuProviderRequests,
} from "@/command-menu/CommandMenuProvider";
import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import { Kbd } from "@/ui/Kbd";
import { slot } from "@/ui/Slot";

export const TitleBar = <M>(h: Html.H<M>) =>
  slot(
    h.header,
    "title-bar",
    "grid h-10 shrink-0 grid-cols-[minmax(0,1fr)_auto_1fr] items-center gap-4 border-b bg-sidebar text-sidebar-foreground [-webkit-app-region:drag] [&_a]:[-webkit-app-region:no-drag] [&_button]:[-webkit-app-region:no-drag]",
  );

export const TitleBarStart = <M>(h: Html.H<M>) =>
  slot(h.div, "title-bar-start", "flex min-w-0 items-center gap-2 ps-2");

export const TitleBarEnd = <M>(h: Html.H<M>) =>
  slot(h.div, "title-bar-end", "flex items-center justify-end gap-1 pe-2");

const TitleBarSearchMessage = UiSchema.TaggedEnum({ ClickedSearch: {} });

export const TitleBarSearch = Html.component({
  name: "TitleBarSearch",
  model: Schema.Null,
  message: TitleBarSearchMessage,
  reads: { menu: CommandMenuProvider },
}).make({
  init: () => null,
  update: ($) =>
    $.send(CommandMenuProvider, CommandMenuProviderRequests.RequestedOpenCommandMenu()),
  view: (h) =>
    Button(h, { size: "sm", variant: "outline" })
      .attrs({ "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K" })
      .class("w-48 justify-start lg:w-72 xl:w-96")
      .on("click", TitleBarSearchMessage.ClickedSearch())
      .children(
        Icon(h, Search01Icon).attr("aria-hidden", "true"),
        h.span.class("text-muted-foreground").children("Search"),
        Kbd(h).class("ms-auto max-lg:hidden").children("Ctrl+K"),
      ),
});
