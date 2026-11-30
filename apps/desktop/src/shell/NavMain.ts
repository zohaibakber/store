import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { PlusSignCircleIcon } from "@hugeicons/core-free-icons";

import { Icon, type IconData } from "@/components/Icon";
import { newSaleShortcut } from "@/host/new-sale-shortcut";
import { formatCount } from "@/lib/format";
import { AppRoute } from "@/routes";
import { Kbd } from "@/ui/Kbd";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/ui/Sidebar";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

export interface NavItem {
  readonly title: string;
  readonly route: AppRoute;
  readonly icon: IconData;
}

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

export const NavMain = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly items: ReadonlyArray<NavItem>;
    readonly badge: (item: NavItem) => C;
    readonly route: AppRoute;
    readonly parked: number;
    readonly collapsed: boolean;
    readonly onNavigate: M;
  },
) => {
  const { badge, collapsed, items, onNavigate, parked, route } = options;
  const pathname = AppRoute.printPath(route);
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
                element: h.a
                  .attr("href", AppRoute.print(AppRoute.NewInvoice()))
                  .attr("aria-keyshortcuts", newSaleShortcut.ariaKeyShortcuts)
                  .on("click", onNavigate),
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
              tooltipped(h, {
                button: SidebarMenuButton(h, {
                  element: h.a.attr("href", AppRoute.print(item.route)).on("click", onNavigate),
                  isActive: isWithin(pathname, AppRoute.printPath(item.route)),
                  variant: "plain",
                }),
                children: [Icon(h, item.icon), h.span.children(item.title)],
                collapsed,
                key: `${item.title}-tooltip`,
                label: item.title,
              }),
              ...badge(item),
            ),
        ),
      ),
    ),
  );
};
