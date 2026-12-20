import {
  HomeIcon,
  Invoice01Icon,
  PackageIcon,
  PlusSignCircleIcon,
  SettingsIcon,
  ShoppingBasket01Icon,
  TagIcon,
  TagsIcon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import { permits } from "@store/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon, type IconData } from "@/components/Icon";
import { newSaleShortcut } from "@/host/new-sale-shortcut";
import { formatCount } from "@/lib/format";
import { parkedSaleCount } from "@/lib/sale-drafts";
import { AppRoute } from "@/routes";
import { RouteProvider } from "@/shell/RouteProvider";
import { routePermission } from "@/staff/access";
import { Kbd } from "@/ui/Kbd";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/ui/Sidebar";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";
import { SaleDraftsProvider } from "@/workspace/SaleDraftsProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

export interface NavItem {
  readonly title: string;
  readonly route: AppRoute;
  readonly icon: IconData;
}

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { title: "Home", route: AppRoute.Home(), icon: HomeIcon },
  { title: "Products", route: AppRoute.Products(), icon: TagIcon },
  { title: "Categories", route: AppRoute.Categories(), icon: TagsIcon },
  { title: "Purchases", route: AppRoute.Purchases(), icon: ShoppingBasket01Icon },
  { title: "Suppliers", route: AppRoute.Suppliers(), icon: UserMultipleIcon },
  { title: "Restock", route: AppRoute.Restock(), icon: PackageIcon },
  { title: "Invoices", route: AppRoute.Invoices(), icon: Invoice01Icon },
  { title: "Settings", route: AppRoute.Settings(), icon: SettingsIcon },
];

const tooltipped = <M, R, E, N, Tag extends "a" | "button", const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly collapsed: boolean;
    readonly key: string;
    readonly label: string;
    readonly button: Html.Element<M, R, E, N, Tag>;
    readonly children: C;
  },
) =>
  options.collapsed
    ? Tooltip(h, {
        key: options.key,
        props: { align: "center", side: "right" },
        view: (tooltip) =>
          h.span
            .class("contents")
            .children(
              tooltip.trigger(options.button).children(options.children),
              TooltipPopup(h, tooltip, { children: [options.label] }),
            ),
      })
    : options.button.children(options.children);

const isWithin = (pathname: string, url: string) =>
  url === "/" ? pathname === "/" : pathname === url || pathname.startsWith(`${url}/`);

const NavMainMessage = UiSchema.TaggedEnum({
  ClickedLink: {},
});

const NavMainEvents = UiSchema.TaggedEnum({
  ClickedNavigationLink: {},
});

const navAnchor = (h: Html.H<typeof NavMainMessage.Type>, route: AppRoute, collapsed: boolean) => {
  const anchor = h.a.attr("href", AppRoute.print(route));
  return collapsed ? anchor : anchor.on("click", NavMainMessage.ClickedLink());
};

const navLink = (
  h: Html.H<typeof NavMainMessage.Type>,
  item: NavItem,
  collapsed: boolean,
  isActive: boolean,
) =>
  tooltipped(h, {
    button: SidebarMenuButton(h, {
      element: navAnchor(h, item.route, collapsed),
      isActive,
      variant: "plain",
    }),
    children: [Icon(h, item.icon), h.span.children(item.title)],
    collapsed,
    key: `${item.title}-tooltip`,
    label: item.title,
  });

export const NavMain = Html.component({
  name: "NavMain",
  model: Schema.Null,
  message: NavMainMessage,
  events: NavMainEvents,
  slots: ["restockBadge"],
  reads: {
    route: RouteProvider,
    drafts: SaleDraftsProvider,
    status: WorkspaceStatus,
    sidebar: SidebarProvider,
  },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.emit(NavMainEvents.ClickedNavigationLink()),
  view: (h) => {
    const route = h.reads.route;
    const pathname = AppRoute.printPath(route);
    const staff = Option.getOrElse(h.reads.status.staff, () => ({ _tag: "disabled" }) as const);
    const parked =
      h.reads.drafts.drafts === null
        ? 0
        : parkedSaleCount(h.reads.drafts.drafts, route._tag === "NewInvoice");
    const collapsed = !h.reads.sidebar.open;
    const items = NAV_ITEMS.filter((item) => permits(staff, routePermission(item.route)));
    const parkedLabel = `${formatCount(parked, "sale")} in progress`;
    const newSaleTitle = parked > 0 ? `New Sale · ${parkedLabel}` : "New Sale";
    return SidebarGroup(h).children(
      SidebarGroupContent(h).children(
        SidebarMenu(h).children(
          SidebarMenuItem(h)
            .key("new-sale")
            .class("-mb-0.5")
            .children(
              tooltipped(h, {
                button: SidebarMenuButton(h, {
                  element: navAnchor(h, AppRoute.NewInvoice(), collapsed).attr(
                    "aria-keyshortcuts",
                    newSaleShortcut.ariaKeyShortcuts,
                  ),
                  variant: "plain",
                }),
                children: [Icon(h, PlusSignCircleIcon), h.span.children("New Sale")],
                collapsed,
                key: "new-sale-tooltip",
                label: newSaleTitle,
              }),
              parked > 0 &&
                h.span
                  .attr("aria-hidden", "true")
                  .class(
                    "pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-primary group-data-[collapsible=icon]:block",
                  ),
              SidebarMenuBadge(h).children(
                h.span
                  .class("flex items-center gap-1.5")
                  .children(
                    parked > 0 &&
                      h.span
                        .attr("aria-label", parkedLabel)
                        .class("tabular-nums")
                        .children(String(parked)),
                    h.span
                      .class(
                        "opacity-0 transition-opacity group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100",
                      )
                      .children(Kbd(h).children(newSaleShortcut.label)),
                  ),
              ),
            ),
          items.map((item) =>
            SidebarMenuItem(h)
              .key(item.title)
              .class("-mb-0.5")
              .children(
                h.lazy(
                  navLink,
                  item,
                  collapsed,
                  isWithin(pathname, AppRoute.printPath(item.route)),
                ),
                item.title === "Restock" && h.slots.restockBadge,
              ),
          ),
        ),
      ),
    );
  },
});
