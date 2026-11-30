import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { InsightsContext, SALES_RANGE_DAYS } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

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

export const HomeInsightsNoDeps = Html.component({
  name: "HomeInsights",
  props: Schema.Struct({ context: InsightsContext, range: Schema.Literals(SALES_RANGE_DAYS) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    summary: { query: InsightsSummary, args: ({ props }) => ({ context: props.context }) },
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
    return h.div
      .class("flex w-full flex-col gap-4")
      .children(
        KpiGrid(h, { period, summary }),
        ...(summary.attention.length === 0
          ? [
              AttentionClear(h),
              h.div
                .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-3")
                .children(
                  RevenueTrend(h, { class: "order-last lg:order-none lg:col-span-2", period }),
                  StockHealth(h, summary),
                ),
            ]
          : [
              h.div
                .class("grid grid-cols-1 gap-4 lg:grid-cols-3")
                .children(
                  AttentionFeed(h, { class: "lg:col-span-2", summary }),
                  StockHealth(h, summary),
                ),
              RevenueTrend(h, { period }),
            ]),
        h.div
          .class("grid grid-cols-1 gap-4 lg:grid-cols-2")
          .children(TopSellers(h, period), SalesRhythm(h, summary)),
        h.div
          .class("grid grid-cols-1 gap-4 lg:grid-cols-2")
          .children(ExpiringSoon(h, summary), RecentInvoices(h, { key: "recent", props: {} })),
      );
  },
});

export const HomeInsights = HomeInsightsNoDeps.pipe(Component.provide(InsightsSummary.layer));
