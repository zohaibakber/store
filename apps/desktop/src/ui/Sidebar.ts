import { SidebarLeftIcon, SidebarRight01Icon } from "@hugeicons/core-free-icons";
import type { ClassValue } from "clsx";
import * as Schema from "effect/Schema";
import { UiSchema, type Component, type View } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import { slot } from "@/ui/Slot";

const SIDEBAR_WIDTH = "15rem";
const SIDEBAR_WIDTH_ICON = "3rem";

const menuButton =
  "peer/menu-button focus-ring flex h-8 w-full items-center gap-2 overflow-hidden rounded-md px-2 text-left text-sm transition-colors group-data-[collapsible=icon]:size-8 hover:bg-accent hover:text-foreground data-[active=true]:bg-accent data-[active=true]:font-medium data-[active=true]:text-foreground [&>span:last-child]:truncate";

const SidebarProviderMessage = UiSchema.TaggedEnum({
  RequestedToggleSidebar: {},
});

const SidebarProviderEvents = UiSchema.TaggedEnum({
  RequestedOpen: { open: Schema.Boolean },
});

export const SidebarProvider = Html.component({
  name: "SidebarProvider",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: Schema.Null,
  message: SidebarProviderMessage,
  events: SidebarProviderEvents,
  shares: {
    value: ({ props }) => ({ open: props.open }),
    schema: Schema.Struct({ open: Schema.Boolean }),
    receives: ["RequestedToggleSidebar"],
  },
  restore: false,
}).make({
  init: () => null,
  update: {
    RequestedToggleSidebar: ($) =>
      $.emit(SidebarProviderEvents.RequestedOpen({ open: !$.props.open })),
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      {
        key: "b",
        message: SidebarProviderMessage.RequestedToggleSidebar(),
        mod: true,
        whileTyping: true,
      },
    ]),
  ],
  parts: (p) => ({
    open: p.props.open,
    state: p.props.open ? ("expanded" as const) : ("collapsed" as const),
  }),
});

export type SidebarParts = Component.Headless.Parts<typeof SidebarProvider>;
export type SidebarState = SidebarParts["state"];

export const SidebarWrapper = <M>(h: Html.H<M>) =>
  slot(
    h.div.style({ "--sidebar-width": SIDEBAR_WIDTH, "--sidebar-width-icon": SIDEBAR_WIDTH_ICON }),
    "sidebar-wrapper",
    "flex w-full",
  );

export const Sidebar = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly children: C; readonly state: SidebarState; readonly class?: ClassValue },
) =>
  h.div
    .attrs({
      "data-collapsible": options.state === "collapsed" ? "icon" : "",
      "data-slot": "sidebar",
      "data-state": options.state,
    })
    .attr("class", "group text-muted-foreground")
    .children(
      slot(
        h.div,
        "sidebar-gap",
        "w-(--sidebar-width) transition-[width] duration-200 ease-linear group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
      ),
      slot(
        h.div,
        "sidebar-container",
        "fixed inset-y-0 left-0 z-10 flex w-(--sidebar-width) flex-col border-e bg-sidebar transition-[width] duration-200 ease-linear group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
        options.class,
      ).children(options.children),
    );

const SidebarTriggerMessage = UiSchema.TaggedEnum({ ClickedSidebarTrigger: {} });

export const SidebarTrigger = Html.component({
  name: "SidebarTrigger",
  props: Schema.Struct({ shownWhen: Schema.Literals(["expanded", "collapsed"]) }),
  model: Schema.Null,
  message: SidebarTriggerMessage,
  reads: { provider: SidebarProvider },
}).make({
  init: () => null,
  update: ($) => $.send(SidebarProvider, SidebarProviderMessage.RequestedToggleSidebar()),
  view: (h) => {
    const { open } = h.reads.provider;
    if (open !== (h.props.shownWhen === "expanded")) return h.div.class("hidden");
    const label = open ? "Collapse sidebar" : "Expand sidebar";
    return slot(
      Button(h, { size: open ? "icon-sm" : "icon", variant: "ghost" })
        .attrs({ "aria-label": label, "aria-keyshortcuts": "Control+B", title: label })
        .on("click", SidebarTriggerMessage.ClickedSidebarTrigger()),
      "sidebar-trigger",
    ).children(Icon(h, open ? SidebarLeftIcon : SidebarRight01Icon));
  },
});

const SidebarRailMessage = UiSchema.TaggedEnum({ ClickedSidebarRail: {} });

export const SidebarRail = Html.component({
  name: "SidebarRail",
  model: Schema.Null,
  message: SidebarRailMessage,
  reads: { provider: SidebarProvider },
}).make({
  init: () => null,
  update: ($) => $.send(SidebarProvider, SidebarProviderMessage.RequestedToggleSidebar()),
  view: (h) =>
    slot(
      h.button.attrs({
        "aria-label": "Toggle Sidebar",
        tabindex: "-1",
        title: "Toggle Sidebar",
        type: "button",
      }),
      "sidebar-rail",
      "absolute inset-y-0 -right-2 z-20 w-4 cursor-w-resize after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 hover:after:bg-border group-data-[state=collapsed]:cursor-e-resize",
    ).on("click", SidebarRailMessage.ClickedSidebarRail()),
});

export const SidebarInset = <M>(h: Html.H<M>) =>
  slot(h.main, "sidebar-inset", "relative flex min-w-0 flex-1 flex-col bg-background");

/** The top 48px of the sidebar. It starts after the window buttons on macOS. */
export const SidebarHeader = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "sidebar-header",
    "window-drag flex h-12 shrink-0 items-center justify-between gap-2 overflow-hidden ps-[max(--spacing(3),env(titlebar-area-x,0px))] pe-2 group-data-[collapsible=icon]:ps-[max(--spacing(2),env(titlebar-area-x,0px))] group-data-[collapsible=icon]:pe-0",
  );

export const SidebarFooter = <M>(h: Html.H<M>) =>
  slot(h.div, "sidebar-footer", "flex flex-col gap-2 p-2");

export const SidebarContent = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly children: C },
) =>
  slot(
    h.div,
    "sidebar-content",
    "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden",
  ).children(options.children);

export const SidebarGroup = <M>(h: Html.H<M>) =>
  slot(h.div, "sidebar-group", "flex w-full min-w-0 flex-col p-2");

export const SidebarMenu = <M>(h: Html.H<M>) =>
  slot(h.ul, "sidebar-menu", "flex w-full min-w-0 flex-col gap-0.5");

export const SidebarMenuItem = <M>(h: Html.H<M>) =>
  slot(h.li, "sidebar-menu-item", "group/menu-item relative");

export const SidebarMenuBadge = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "sidebar-menu-badge",
    "pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs font-medium tabular-nums select-none group-data-[collapsible=icon]:hidden",
  );

export interface SidebarMenuButtonOptions<M, R, E, N, Tag extends string> {
  readonly isActive?: boolean;
  readonly element: Html.Element<M, R, E, N, Tag>;
}

export const SidebarMenuButton = <M, R, E, N, Tag extends string>(
  _h: Html.H<M>,
  options: SidebarMenuButtonOptions<M, R, E, N, Tag>,
) =>
  slot(
    options.element.attr("data-active", String(options.isActive ?? false)),
    "sidebar-menu-button",
    menuButton,
  );
