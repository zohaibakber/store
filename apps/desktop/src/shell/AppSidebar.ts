import {
  HomeIcon,
  Invoice01Icon,
  PackageIcon,
  SettingsIcon,
  ShoppingBasket01Icon,
  TagIcon,
  TagsIcon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import { permits, StockPolicy, type StaffState } from "@store/contracts";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { insightsContextOf } from "@/domain/InsightsContext";
import { isHalted, syncIssueOf } from "@/domain/SyncStatus";
import { restockActionCount } from "@/insights/presentation";
import { formatCount, pluralize } from "@/lib/format";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute, appPathOf } from "@/routes";
import { NavMain } from "@/shell/NavMain";
import { NavUser } from "@/shell/NavUser";
import { WorkspaceLogo } from "@/shell/WorkspaceLogo";
import { routePermission } from "@/staff/access";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenuBadge,
  SidebarRail,
  type SidebarState,
} from "@/ui/Sidebar";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

export const RestockBadgeNoDeps = Html.component({
  name: "RestockBadge",
  props: Schema.Struct({ policy: StockPolicy }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { status: WorkspaceStatus },
  queries: {
    activity: { query: SyncActivity, args: () => ({}) },
    summary: {
      query: InsightsSummary,
      args: ({ props }) => ({ context: insightsContextOf(props.policy) }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { status } = syncIssueOf(h.reads.status, h.queries.activity);
    const pending = Option.match(AsyncResult.value(h.queries.activity), {
      onNone: () => true,
      onSome: (read) => read.activity.firstSyncPending && !isHalted(status),
    });
    if (pending) return h.span.class("hidden");
    const count = Option.match(AsyncResult.value(h.queries.summary), {
      onNone: () => 0,
      onSome: (read) => (read.summary === null ? 0 : restockActionCount(read.summary.counts)),
    });
    if (count === 0) return h.span.class("hidden");
    return SidebarMenuBadge(h)
      .attr(
        "aria-label",
        `${formatCount(count, "product")} ${pluralize(count, "needs", "need")} restocking`,
      )
      .children(h.span.class("tabular-nums").children(count > 99 ? "99+" : String(count)));
  },
});

export const RestockBadge = RestockBadgeNoDeps.pipe(
  Component.provide([InsightsSummary.layer, SyncActivity.layer]),
);

const NAV_ITEMS = [
  { title: "Home", route: AppRoute.Home(), icon: HomeIcon },
  { title: "Products", route: AppRoute.Products(), icon: TagIcon },
  { title: "Categories", route: AppRoute.Categories(), icon: TagsIcon },
  { title: "Purchases", route: AppRoute.Purchases(), icon: ShoppingBasket01Icon },
  { title: "Suppliers", route: AppRoute.Suppliers(), icon: UserMultipleIcon },
  { title: "Restock", route: AppRoute.Restock(), icon: PackageIcon },
  { title: "Invoices", route: AppRoute.Invoices(), icon: Invoice01Icon },
  { title: "Settings", route: AppRoute.Settings(), icon: SettingsIcon },
] as const;

export const AppSidebar = <M>(
  h: Html.H<M>,
  options: {
    readonly state: SidebarState;
    readonly route: AppRoute;
    readonly staff: StaffState;
    readonly parked: number;
    readonly policy: StockPolicy;
    readonly onNavigate: M;
  },
) => {
  const items = NAV_ITEMS.filter((item) =>
    permits(options.staff, routePermission(appPathOf(item.route))),
  );
  return Sidebar(h, {
    children: [
      SidebarHeader(h)
        .class("-mb-2")
        .children(
          h.div
            .class(
              "flex h-8 items-center px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0",
            )
            .children(WorkspaceLogo(h, { key: "workspace-logo" })),
        ),
      SidebarContent(h, {
        children: [
          NavMain(h, {
            badge: (item) => [
              item.title === "Restock" &&
                RestockBadge(h, { key: "restock-badge", props: { policy: options.policy } }),
            ],
            collapsed: options.state === "collapsed",
            items,
            onNavigate: options.onNavigate,
            parked: options.parked,
            route: options.route,
          }),
        ],
      }),
      SidebarFooter(h).children(NavUser(h, { key: "nav-user" })),
      SidebarRail(h, { key: "rail" }),
    ],
    class: "top-10 h-auto",
    collapsible: "icon",
    state: options.state,
  });
};
