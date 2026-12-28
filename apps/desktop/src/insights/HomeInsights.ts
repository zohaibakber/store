import { InsightsContext, SALES_RANGE_DAYS } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";

import { DetailLoadError } from "@/components/DetailLoadError";
import { PageLoading } from "@/components/Loading";
import { InsightsBuilding } from "@/insights/InsightsBuilding";
import { KpiGrid } from "@/insights/Kpis";
import { RecentInvoices } from "@/insights/RecentInvoices";
import {
  AttentionClear,
  AttentionFeed,
  ExpiringSoon,
  RevenueTrend,
  SalesRhythm,
  StockHealth,
  TopSellers,
} from "@/insights/Sections";
import { InsightsSummary } from "@/queries/InsightsSummary";

export const HomeInsights = Html.component({
  name: "HomeInsights",
  props: Schema.Struct({ context: InsightsContext, range: Schema.Literals(SALES_RANGE_DAYS) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    summary: {
      query: InsightsSummary,
      restore: false,
      args: ({ props }) => ({ context: props.context }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const result = h.queries.summary;
    if (AsyncResult.isFailure(result)) {
      return DetailLoadError(h, { error: result.cause, subject: "insights" });
    }
    if (!AsyncResult.isSuccess(result)) return PageLoading(h);
    const { summary, status } = result.value;
    if (summary === null) return InsightsBuilding(h, status);
    const period = summary.sales.periods[h.props.range];
    const clear = summary.attention.length === 0;
    const attention = () =>
      clear ? AttentionClear(h) : AttentionFeed(h, { class: "lg:col-span-2", summary });
    const stock = () => StockHealth(h, summary);
    const revenue = () => RevenueTrend(h, { period });
    const overview = clear
      ? [
          attention,
          () =>
            h.div
              .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-3")
              .children(RevenueTrend(h, { class: "lg:col-span-2", period }), stock()),
        ]
      : [
          () =>
            h.div
              .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-3")
              .children(attention(), stock()),
          revenue,
        ];
    const sections = [
      () => KpiGrid(h, { period, summary }),
      ...overview,
      () =>
        h.div
          .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-2")
          .children(TopSellers(h, period), SalesRhythm(h, summary)),
      () =>
        h.div
          .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-2")
          .children(ExpiringSoon(h, summary), RecentInvoices(h, { key: "recent", props: {} })),
    ];
    return VirtualList(h, {
      key: "dashboard",
      props: {
        count: sections.length,
        itemSize: 320,
        initialCount: 2,
        overscan: 0,
        scrollContainer: { selector: '[data-scroll-restoration-id="app-content"]' },
      },
      view: (list) =>
        list
          .list(h.div.class("flex w-full flex-col gap-4"))
          .children(
            list.items.map((index) =>
              list.item({ element: h.div.key(String(index)), index }).children(sections[index]!()),
            ),
          ),
    });
  },
});
