import { UiSchema, type Component, type View } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { SidebarLeftIcon, SidebarRight01Icon } from "@hugeicons/core-free-icons";
import { cva, type VariantProps } from "class-variance-authority";
import type { ClassValue } from "clsx";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import { ScrollArea } from "@/ui/ScrollArea";
import { Separator } from "@/ui/Separator";
import { slot } from "@/ui/Slot";

const SIDEBAR_WIDTH = "15rem";
const SIDEBAR_WIDTH_ICON = "3rem";

export const sidebarMenuButtonVariants = cva(
  "peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-lg p-2 text-left text-sm ring-sidebar-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pe-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[state=open]:hover:bg-sidebar-accent data-[state=open]:hover:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:shrink-0 [&>svg:not([class*='size-'])]:size-4",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-8 text-sm",
        lg: "h-12 text-sm group-data-[collapsible=icon]:p-0!",
        sm: "h-7 text-xs",
      },
      variant: {
        default: "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        plain: "hover:bg-transparent hover:text-sidebar-accent-foreground",
        outline:
          "bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]",
      },
    },
  },
);

const SidebarProviderMessage = UiSchema.TaggedEnum({
  ChangedMobile: { mobile: Schema.Boolean },
  RequestedToggleSidebar: {},
});

const SidebarProviderEvents = UiSchema.TaggedEnum({
  RequestedOpen: { open: Schema.Boolean },
});

export const SidebarProvider = Html.component({
  name: "SidebarProvider",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: Schema.Struct({ mobile: Schema.Boolean }),
  message: SidebarProviderMessage,
  events: SidebarProviderEvents,
  shares: {
    value: ({ model, props }) => ({ mobile: model.mobile, open: props.open }),
    schema: Schema.Struct({ mobile: Schema.Boolean, open: Schema.Boolean }),
    receives: ["RequestedToggleSidebar"],
  },
  restore: false,
}).make({
  init: () => ({ mobile: false }),
  update: ($, message) =>
    SidebarProviderMessage.match(message, {
      ChangedMobile: ({ mobile }) => ({ mobile }),
      RequestedToggleSidebar: () =>
        $.emit(SidebarProviderEvents.RequestedOpen({ open: !$.props.open })),
    }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(width < 48rem)", (mobile) =>
      SidebarProviderMessage.ChangedMobile({ mobile }),
    ),
    HtmlSubscription.shortcuts([
      {
        key: "b",
        message: SidebarProviderMessage.RequestedToggleSidebar(),
        mod: true,
        whileTyping: true,
      },
    ]),
  ],
  parts: (p, model) => ({
    mobile: model.mobile,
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
    "group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar",
  );

export interface SidebarOptions<C> {
  readonly children: C;
  readonly state: SidebarState;
  readonly side?: "left" | "right";
  readonly variant?: "sidebar" | "floating" | "inset";
  readonly collapsible?: "offcanvas" | "icon" | "none";
  readonly class?: ClassValue;
}

export const Sidebar = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: SidebarOptions<C>,
) => {
  const {
    children,
    collapsible = "offcanvas",
    side = "left",
    state,
    variant = "sidebar",
  } = options;
  if (collapsible === "none") {
    return slot(
      h.div,
      "sidebar",
      "flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground",
      options.class,
    ).children(children);
  }
  const inset = variant === "floating" || variant === "inset";
  return h.div
    .attrs({
      "data-collapsible": state === "collapsed" ? collapsible : "",
      "data-side": side,
      "data-slot": "sidebar",
      "data-state": state,
      "data-variant": variant,
    })
    .attr("class", "group peer hidden text-sidebar-foreground md:block")
    .children(
      slot(
        h.div,
        "sidebar-gap",
        "relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear",
        "group-data-[collapsible=offcanvas]:w-0",
        "group-data-[side=right]:rotate-180",
        inset
          ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]"
          : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
      ),
      slot(
        h.div,
        "sidebar-container",
        "fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear md:flex",
        side === "left"
          ? "left-0 group-data-[collapsible=offcanvas]:-left-(--sidebar-width)"
          : "right-0 group-data-[collapsible=offcanvas]:-right-(--sidebar-width)",
        inset
          ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
          : "group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l",
        options.class,
      ).children(
        slot(
          h.div.attr("data-sidebar", "sidebar"),
          "sidebar-inner",
          "flex h-full w-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border group-data-[variant=floating]:shadow-sm/5",
        ).children(children),
      ),
    );
};

const SidebarTriggerMessage = UiSchema.TaggedEnum({ ClickedSidebarTrigger: {} });

export const SidebarTrigger = Html.component({
  name: "SidebarTrigger",
  model: Schema.Null,
  message: SidebarTriggerMessage,
  reads: { provider: SidebarProvider },
}).make({
  init: () => null,
  update: ($) => $.send(SidebarProvider, SidebarProviderMessage.RequestedToggleSidebar()),
  view: (h) =>
    slot(
      Button(h, { size: "icon", variant: "ghost" })
        .attr("data-sidebar", "trigger")
        .on("click", SidebarTriggerMessage.ClickedSidebarTrigger()),
      "sidebar-trigger",
      "size-7",
    ).children(
      Icon(h, h.reads.provider.open ? SidebarLeftIcon : SidebarRight01Icon),
      h.span.attr("class", "sr-only").children("Toggle Sidebar"),
    ),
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
        "data-sidebar": "rail",
        tabindex: "-1",
        title: "Toggle Sidebar",
        type: "button",
      }),
      "sidebar-rail",
      "absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 transition-all ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] hover:after:bg-sidebar-border sm:flex",
      "in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize",
      "[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize",
      "group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full hover:group-data-[collapsible=offcanvas]:bg-sidebar",
      "[[data-side=left][data-collapsible=offcanvas]_&]:-right-2",
      "[[data-side=right][data-collapsible=offcanvas]_&]:-left-2",
    ).on("click", SidebarRailMessage.ClickedSidebarRail()),
});

export const SidebarInset = <M>(h: Html.H<M>) =>
  slot(
    h.main,
    "sidebar-inset",
    "relative flex w-full flex-1 flex-col bg-background",
    "md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ms-0 md:peer-data-[variant=inset]:rounded-xl md:peer-data-[variant=inset]:shadow-sm/5 md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ms-2",
  );

export const SidebarHeader = <M>(h: Html.H<M>) =>
  slot(h.div.attr("data-sidebar", "header"), "sidebar-header", "flex flex-col gap-2 p-2");

export const SidebarFooter = <M>(h: Html.H<M>) =>
  slot(h.div.attr("data-sidebar", "footer"), "sidebar-footer", "flex flex-col gap-2 p-2");

export const SidebarSeparator = <M>(h: Html.H<M>) =>
  slot(
    Separator(h, { class: "mx-2 w-auto bg-sidebar-border" }).attr("data-sidebar", "separator"),
    "sidebar-separator",
  );

export const SidebarContent = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly children: C },
) =>
  ScrollArea(h, {
    children: [
      slot(
        h.div.attr("data-sidebar", "content"),
        "sidebar-content",
        "flex h-full flex-col gap-2 group-data-[collapsible=icon]:overflow-hidden",
      ).children(options.children),
    ],
    fill: true,
    scrollFade: true,
  });

export const SidebarGroup = <M>(h: Html.H<M>) =>
  slot(
    h.div.attr("data-sidebar", "group"),
    "sidebar-group",
    "relative flex w-full min-w-0 flex-col p-2",
  );

export const SidebarGroupContent = <M>(h: Html.H<M>) =>
  slot(h.div.attr("data-sidebar", "group-content"), "sidebar-group-content", "w-full text-sm");

export const SidebarMenu = <M>(h: Html.H<M>) =>
  slot(h.ul.attr("data-sidebar", "menu"), "sidebar-menu", "flex w-full min-w-0 flex-col gap-1");

export const SidebarMenuItem = <M>(h: Html.H<M>) =>
  slot(h.li.attr("data-sidebar", "menu-item"), "sidebar-menu-item", "group/menu-item relative");

export const SidebarMenuBadge = <M>(h: Html.H<M>) =>
  slot(
    h.div.attr("data-sidebar", "menu-badge"),
    "sidebar-menu-badge",
    "pointer-events-none absolute right-1 flex h-5 min-w-5 items-center justify-center rounded-lg px-1 font-mono text-xs font-medium text-sidebar-foreground tabular-nums select-none",
    "peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[active=true]/menu-button:text-sidebar-accent-foreground",
    "peer-data-[size=sm]/menu-button:top-1",
    "peer-data-[size=default]/menu-button:top-1.5",
    "peer-data-[size=lg]/menu-button:top-2.5",
    "group-data-[collapsible=icon]:hidden",
  );

export interface SidebarMenuButtonOptions<M, R, E, N, Tag extends string> extends VariantProps<
  typeof sidebarMenuButtonVariants
> {
  readonly isActive?: boolean;
  readonly element?: Html.Element<M, R, E, N, Tag> | undefined;
}

export function SidebarMenuButton<M>(
  h: Html.H<M>,
  options?: VariantProps<typeof sidebarMenuButtonVariants> & { readonly isActive?: boolean },
): Html.Element<M, never, Html.EventsOf<"button">, HTMLButtonElement, "button">;
export function SidebarMenuButton<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: SidebarMenuButtonOptions<M, R, E, N, Tag> & {
    readonly element: Html.Element<M, R, E, N, Tag>;
  },
): Html.Element<M, R, E, N, Tag>;
export function SidebarMenuButton<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: SidebarMenuButtonOptions<M, R, E, N, Tag> = {},
) {
  const { element, isActive = false, ...variants } = options;
  const size = variants.size ?? "default";
  const base = sidebarMenuButtonVariants(variants);
  const marks = {
    "data-active": String(isActive),
    "data-sidebar": "menu-button",
    "data-size": size,
  };
  return element === undefined
    ? slot(h.button.attr("type", "button").attrs(marks), "sidebar-menu-button", base)
    : slot(element.attrs(marks), "sidebar-menu-button", base);
}
