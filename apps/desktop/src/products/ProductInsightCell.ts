import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { InsightsContext, ProductId } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { formatStock } from "@/components/products/stock";
import { StatusLabel } from "@/components/StatusBadge";
import { EMPTY } from "@/lib/format";
import { ProductInsight } from "@/queries/ProductInsight";

export const ProductInsightCellNoDeps = Html.component({
  name: "ProductInsightCell",
  props: Schema.Struct({
    productId: ProductId,
    context: InsightsContext,
    field: Schema.Literals(["stock", "status"]),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    insight: {
      query: ProductInsight,
      args: ({ props }) => ({ productId: props.productId, context: props.context }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const insight = AsyncResult.isSuccess(h.queries.insight) ? h.queries.insight.value : null;
    if (insight === null) return h.span.class("text-muted-foreground").children(EMPTY);
    return h.props.field === "stock"
      ? h.span
          .class(insight.onHandUnits === 0 ? "text-muted-foreground" : undefined)
          .children(formatStock(insight.onHandUnits, insight.unitsPerPack, insight.tracksPacks))
      : h.span
          .class(insight.status === "inactive" ? "text-muted-foreground" : undefined)
          .children(StatusLabel(h, insight.status));
  },
});

export const ProductInsightCell = ProductInsightCellNoDeps.pipe(
  Component.provide(ProductInsight.layer),
);
