import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { EyeClosedIcon, EyeIcon } from "@hugeicons/core-free-icons";
import { InsightsContext, type RestockView } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { EMPTY, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";

type TileSpec = {
  readonly label: string;
  readonly view: RestockView;
  readonly status: "out" | "critical" | "low" | "overstock" | "dead";
  readonly tone: "error" | "warning" | "none";
};

const TILES: ReadonlyArray<TileSpec> = [
  { label: "Out of stock", view: "out", status: "out", tone: "error" },
  { label: "Running out", view: "critical", status: "critical", tone: "error" },
  { label: "Reorder", view: "low", status: "low", tone: "warning" },
  { label: "Overstocked", view: "overstock", status: "overstock", tone: "none" },
  { label: "Not selling", view: "dead", status: "dead", tone: "none" },
];

const StockTilesMessage = UiSchema.TaggedEnum({ ClickedToggleStockValue: {} });

export const StockTilesNoDeps = Html.component({
  name: "StockTiles",
  props: Schema.Struct({ context: InsightsContext }),
  model: Schema.Struct({ valueVisible: Schema.Boolean }),
  message: StockTilesMessage,
  queries: {
    summary: { query: InsightsSummary, args: ({ props }) => ({ context: props.context }) },
  },
}).make({
  init: () => ({ valueVisible: false }),
  update: ($, message) =>
    StockTilesMessage.match(message, {
      ClickedToggleStockValue: () => $.evolve({ valueVisible: (visible) => !visible }),
    }),
  view: (h, model) => {
    const summary = AsyncResult.isSuccess(h.queries.summary)
      ? h.queries.summary.value.summary
      : null;
    const value = summary === null ? EMPTY : formatPrice(summary.inventory.valueAtCost);
    const actionLabel = model.valueVisible ? "Hide stock value" : "Show stock value";
    const tile = (spec: TileSpec) => {
      const count = summary?.counts[spec.status] ?? null;
      return h.a
        .key(spec.view)
        .attr("href", AppRoute.print(AppRoute.Restock({ search: { view: spec.view } })))
        .class(
          "bg-background px-3 py-1.5 outline-none hover:bg-accent/40 focus-visible:bg-accent/40",
        )
        .children(
          h.p.class("truncate text-xs text-muted-foreground").children(spec.label),
          h.p
            .class(
              cn(
                "text-base font-medium tabular-nums",
                count !== null &&
                  count > 0 &&
                  spec.tone === "error" &&
                  "text-destructive-foreground",
                count !== null && count > 0 && spec.tone === "warning" && "text-warning-foreground",
              ),
            )
            .children(count === null ? EMPTY : formatNumber(count)),
        );
    };
    return h.div
      .attr("aria-live", "polite")
      .class(
        "grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 md:grid-cols-6",
      )
      .children(
        TILES.map(tile),
        h.div
          .key("stock-value")
          .class("group relative bg-background px-3 py-1.5")
          .children(
            h.p
              .attr("title", "Stock value at cost")
              .class("truncate text-xs text-muted-foreground")
              .children("Stock value"),
            h.p
              .attr(
                "aria-label",
                model.valueVisible ? `Stock value ${value}` : "Stock value hidden",
              )
              .class("text-base font-medium tabular-nums")
              .children(model.valueVisible ? value : "••••••"),
            h.div
              .class(
                "absolute inset-e-2 top-1/2 -translate-y-1/2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100",
              )
              .children(
                Button(h, { size: "icon-xs", variant: "ghost" })
                  .attrs({
                    "aria-label": actionLabel,
                    "aria-pressed": model.valueVisible ? "true" : "false",
                    title: actionLabel,
                  })
                  .on("click", StockTilesMessage.ClickedToggleStockValue())
                  .children(
                    Icon(h, model.valueVisible ? EyeClosedIcon : EyeIcon).attr(
                      "aria-hidden",
                      "true",
                    ),
                  ),
              ),
          ),
      );
  },
});

export const StockTiles = StockTilesNoDeps.pipe(Component.provide(InsightsSummary.layer));
