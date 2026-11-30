import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { InsightsContext, ProductId, type ProductInsight as InsightRecord } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import { serviceLevelFor } from "@store/services/insights";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { FrameCard } from "@/components/FrameCard";
import {
  describeDemand,
  formatOrder,
  formatRate,
  formatShare,
  formatStockCover,
} from "@/components/insights/presentation";
import {
  formatOrderNumber,
  PROGRESS_META,
  supplierNamesOf,
  UNKNOWN_SUPPLIER,
} from "@/components/purchases/presentation";
import { StatusBadge } from "@/components/StatusBadge";
import { productsOnOrder } from "@/inventory/purchasing";
import { EMPTY, formatCount } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { OpenOrderLines } from "@/queries/OpenOrderLines";
import { ProductInsight } from "@/queries/ProductInsight";
import { Suppliers } from "@/queries/Suppliers";
import { AppRoute } from "@/routes";

const PLAN_LABELS = [
  "Demand",
  "Usable stock",
  "Cover",
  "Runs out",
  "Safety stock",
  "Reorder point",
  "Suggested order",
  "Class",
] as const;

type PlanLabel = (typeof PLAN_LABELS)[number];

const planValues = (insight: InsightRecord, context: InsightsContext) =>
  ({
    Demand: `${formatRate(insight.demand.dailyRate)} / day`,
    "Usable stock": formatCount(insight.usableUnits, "unit"),
    Cover: formatStockCover(insight),
    "Runs out": insight.stockoutAt === null ? EMPTY : formatDate(insight.stockoutAt),
    "Safety stock": formatCount(insight.safetyStock, "unit"),
    "Reorder point": formatCount(insight.reorderPoint, "unit"),
    "Suggested order":
      insight.order === null
        ? EMPTY
        : `${formatOrder(insight.order)}${insight.order.cost === null ? "" : ` · ${formatPrice(insight.order.cost)}`}`,
    Class: `${insight.abc} · ${formatShare(serviceLevelFor(context.policy, insight.abc))} service level`,
  }) satisfies Record<PlanLabel, string>;

const expiryNote = (insight: InsightRecord) => {
  const expired =
    insight.expiredUnits > 0
      ? `${formatCount(insight.expiredUnits, "unit")} already expired. `
      : "";
  const single = insight.expiryRiskUnits === 1;
  const risk =
    insight.expiryRiskUnits > 0
      ? `${formatCount(insight.expiryRiskUnits, "unit")} will likely expire before ${single ? "it sells" : "they sell"}, so ${single ? "it doesn't" : "they don't"} count as usable stock.`
      : "";
  return `${expired}${risk}`;
};

export const ProductStockPlanNoDeps = Html.component({
  name: "ProductStockPlan",
  props: Schema.Struct({ productId: ProductId, context: InsightsContext }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    insight: {
      query: ProductInsight,
      args: ({ props }) => ({ productId: props.productId, context: props.context }),
    },
    orders: { query: OpenOrderLines, args: ({ props }) => ({ productIds: [props.productId] }) },
    suppliers: { query: Suppliers, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { context, productId } = h.props;
    const insight = AsyncResult.isSuccess(h.queries.insight) ? h.queries.insight.value : null;
    const values = insight === null ? null : planValues(insight, context);
    const onOrder = AsyncResult.isSuccess(h.queries.orders)
      ? productsOnOrder(h.queries.orders.value).get(productId)
      : undefined;
    const names = supplierNamesOf(
      AsyncResult.isSuccess(h.queries.suppliers) ? h.queries.suppliers.value : [],
    );
    const note = insight === null ? "" : expiryNote(insight);

    return FrameCard(h, {
      title: "Stock plan",
      description: insight === null ? undefined : describeDemand(insight.demand),
      action: insight === null ? undefined : [StatusBadge(h, insight.status)],
      flush: true,
      children: [
        h.div.class("flex flex-col gap-2 px-4 py-3").children(
          h.dl.class("grid grid-cols-1 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2").children(
            PLAN_LABELS.map((label) => {
              const value = values === null ? EMPTY : values[label];
              return h.div
                .key(label)
                .class("flex h-6 items-center justify-between gap-4")
                .children(
                  h.dt.class("truncate text-muted-foreground").children(label),
                  h.dd
                    .class(
                      "text-right whitespace-nowrap tabular-nums",
                      value === EMPTY && "text-muted-foreground",
                    )
                    .children(value),
                );
            }),
          ),
          note !== "" && h.p.class("text-xs text-muted-foreground").children(note),
        ),
        onOrder !== undefined &&
          onOrder.lines.length > 0 &&
          h.div.class("flex flex-col gap-1.5 border-t px-4 py-3 text-sm").children(
            h.div
              .class("flex h-6 items-center justify-between gap-4")
              .children(
                h.span.class("text-muted-foreground").children("On order"),
                h.span
                  .class("tabular-nums")
                  .children(formatCount(onOrder.onOrderBaseUnits, "unit")),
              ),
            h.ul.class("flex flex-col gap-1").children(
              onOrder.lines.map((line) =>
                h.li
                  .key(line.lineId)
                  .class("flex items-center justify-between gap-4 text-xs")
                  .children(
                    h.a
                      .attr(
                        "href",
                        AppRoute.print(AppRoute.Purchase({ params: { orderId: line.orderId } })),
                      )
                      .class(
                        "min-w-0 truncate font-medium outline-none hover:underline focus-visible:underline",
                      )
                      .children(
                        `Order ${formatOrderNumber(line.orderNumber)} · ${names.get(line.supplierId) ?? UNKNOWN_SUPPLIER}`,
                      ),
                    h.span
                      .class("shrink-0 text-muted-foreground tabular-nums")
                      .children(
                        `${PROGRESS_META[line.status].label} · ${formatCount(line.remainingBaseUnits, "unit")} due`,
                      ),
                  ),
              ),
            ),
          ),
      ],
    });
  },
});

export const ProductStockPlan = ProductStockPlanNoDeps.pipe(
  Component.provide([ProductInsight.layer, OpenOrderLines.layer, Suppliers.layer]),
);
