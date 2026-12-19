import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

import { insightsContextOf } from "@/domain/InsightsContext";
import { isHalted, syncIssueOf } from "@/domain/SyncStatus";
import { restockActionCount } from "@/insights/presentation";
import { formatCount, pluralize } from "@/lib/format";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { SyncActivity } from "@/queries/SyncActivity";
import { NavMain } from "@/shell/NavMain";
import { NavUser } from "@/shell/NavUser";
import { WorkspaceLogo } from "@/shell/WorkspaceLogo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenuBadge,
  SidebarRail,
  type SidebarState,
} from "@/ui/Sidebar";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const RestockBadge = Html.component({
  name: "RestockBadge",
  model: Schema.Null,
  message: Schema.Never,
  reads: { status: WorkspaceStatus, policy: StockPolicyProvider },
  queries: {
    activity: { query: SyncActivity, args: () => ({}) },
    summary: {
      query: InsightsSummary,
      args: ({ reads }) => ({ context: insightsContextOf(reads.policy) }),
    },
  },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { status } = syncIssueOf(h.reads.status, h.queries.activity);
    const pending = AsyncResult.value(h.queries.activity).pipe(
      Option.map((read) => read.activity.firstSyncPending && !isHalted(status)),
      Option.getOrElse(() => true),
    );
    if (pending) return h.span.class("hidden");
    const count = AsyncResult.value(h.queries.summary).pipe(
      Option.flatMap((read) => Option.fromNullishOr(read.summary)),
      Option.map((summary) => restockActionCount(summary.counts)),
      Option.getOrElse(() => 0),
    );
    if (count === 0) return h.span.class("hidden");
    return SidebarMenuBadge(h)
      .attr(
        "aria-label",
        `${formatCount(count, "product")} ${pluralize(count, "needs", "need")} restocking`,
      )
      .children(h.span.class("tabular-nums").children(count > 99 ? "99+" : String(count)));
  },
});

export const AppSidebar = <M>(
  h: Html.H<M>,
  options: {
    readonly state: SidebarState;
    readonly onNavigate: M;
  },
) =>
  Sidebar(h, {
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
            key: "nav-main",
            onEmit: { ClickedNavigationLink: () => options.onNavigate },
            slots: {
              restockBadge: RestockBadge(h, { key: "restock-badge" }),
            },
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
