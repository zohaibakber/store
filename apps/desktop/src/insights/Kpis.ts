import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { InsightsSummary, SalesPeriod } from "@store/contracts";
import { formatPrice } from "@store/services/format";

import { changeTone, formatChange, formatShare } from "@/components/insights/presentation";
import { EMPTY, formatCount, formatNumber } from "@/lib/format";
import { Badge } from "@/ui/Badge";

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 28;

const Sparkline = <M>(h: Html.H<M>, values: ReadonlyArray<number>, label: string) => {
  if (values.filter((value) => value > 0).length < 3) return null;
  const max = Math.max(...values, 1);
  const slot = SPARK_WIDTH / values.length;
  const bar = Math.max(1, slot * 0.6);
  return h.svg
    .attrs({
      "aria-label": label,
      preserveAspectRatio: "none",
      role: "img",
      viewBox: `0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`,
    })
    .class("h-6 w-full text-chart-1")
    .children(
      values.map((value, index) => {
        const height = value === 0 ? 0 : Math.max(1, (value / max) * SPARK_HEIGHT);
        return h.rect.key(String(index)).attrs({
          fill: "currentColor",
          height: String(height),
          width: String(bar),
          x: String(index * slot + (slot - bar) / 2),
          y: String(SPARK_HEIGHT - height),
        });
      }),
    );
};

const Delta = <M>(h: Html.H<M>, value: number | null) => {
  const label = formatChange(value);
  if (label === null) return null;
  const tone = changeTone(value);
  return Badge(h, { variant: tone === "secondary" ? "secondary" : tone }).children(
    h.span.class("tabular-nums").children(label),
  );
};

const Kpi = <M, const C extends View.Children<M, never>>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly change?: number | null;
    readonly detail: string;
    readonly children?: C;
  },
) =>
  h.div
    .key(options.label)
    .class("flex min-w-0 flex-col gap-1 bg-card px-4 py-3")
    .children(
      h.div
        .class("flex items-center justify-between gap-2")
        .children(
          h.span.class("truncate text-sm text-muted-foreground").children(options.label),
          options.change === undefined ? null : Delta(h, options.change),
        ),
      h.span
        .class("text-lg font-medium wrap-anywhere tabular-nums lg:text-2xl")
        .children(options.value),
      h.span.class("truncate text-xs text-muted-foreground").children(options.detail),
      options.children,
    );

const Note = <M>(h: Html.H<M>, text: string) =>
  h.span.class("text-xs text-muted-foreground tabular-nums").children(text);

export const KpiGrid = <M>(
  h: Html.H<M>,
  options: { readonly period: SalesPeriod; readonly summary: InsightsSummary },
) => {
  const { period, summary } = options;
  const span = `previous ${period.days} days`;
  const series = period.series.map((day) => day.revenue);
  return h.section
    .attr("aria-label", "Key figures")
    .class(
      "grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4",
    )
    .children(
      Kpi(h, {
        label: "Revenue",
        value: formatPrice(period.revenue),
        change: period.revenueChange,
        detail: `${formatPrice(period.previousRevenue)} in the ${span}`,
        children: [Sparkline(h, series, `Daily revenue, last ${period.days} days`)],
      }),
      Kpi(h, {
        label: "Gross profit",
        value: period.grossProfit === null ? EMPTY : formatPrice(period.grossProfit),
        detail:
          period.grossProfit === null
            ? "Add purchase prices to see profit"
            : period.costCoverage < 0.995
              ? `Covers ${formatShare(period.costCoverage)} of sales with known costs`
              : "Revenue minus purchase cost",
        children: [period.margin === null ? null : Note(h, `${formatShare(period.margin)} margin`)],
      }),
      Kpi(h, {
        label: "Sales",
        value: formatNumber(period.invoices),
        change: period.invoicesChange,
        detail:
          period.averageBasket === null
            ? "No sales in this period"
            : `${formatPrice(period.averageBasket)} average sale`,
        children: [
          Note(
            h,
            `${formatCount(summary.sales.today.invoices, "sale")} today · ${formatPrice(summary.sales.today.revenue)}`,
          ),
        ],
      }),
      Kpi(h, {
        label: "Stock value",
        value: formatPrice(summary.inventory.valueAtCost),
        detail: `${formatPrice(summary.inventory.valueAtRetail)} at retail`,
        children: [
          summary.inventory.deadStockValue > 0
            ? Note(h, `${formatPrice(summary.inventory.deadStockValue)} not selling`)
            : null,
        ],
      }),
    );
};
