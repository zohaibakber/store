import type { Html } from "@effect/ui/html";
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  ChartLineData02Icon,
  CheckmarkCircle02Icon,
  PackageAdd01Icon,
  PackageIcon,
} from "@hugeicons/core-free-icons";
import type {
  InsightsSummary,
  RestockView,
  SalesPeriod,
  StockStatus,
  TopProduct,
} from "@store/contracts";
import { formatPrice } from "@store/services/format";

import { Chart } from "@/components/Chart";
import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import {
  formatHour,
  formatOrder,
  formatShare,
  formatStockCover,
  HEALTH_ORDER,
  STATUS_META,
  WEEKDAY_SHORT,
} from "@/components/insights/presentation";
import { StatusBadge, StatusDot } from "@/components/StatusBadge";
import { revenueTrendDefinition, weekdayDefinition } from "@/insights/ChartDefinitions";
import { InsightMeter } from "@/insights/InsightMeter";
import { EmptyState, End, Muted, ProductLink, ViewAll } from "@/insights/SectionParts";
import { EMPTY, formatCount, formatNumber } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";

const ATTENTION_LIMIT = 6;
const REVENUE_CHART_HEIGHT = 160;
const WEEKDAY_CHART_HEIGHT = 128;

const HEALTH_VIEW = {
  out: "out",
  critical: "critical",
  low: "low",
  healthy: "all",
  overstock: "overstock",
  dead: "dead",
  inactive: "all",
} satisfies Record<StockStatus, RestockView>;

const restockHref = (view?: RestockView) =>
  AppRoute.print(AppRoute.Restock({ search: view === undefined ? {} : { view } }));

const head = <M>(
  h: Html.H<M>,
  label: string,
  options: { readonly end?: boolean; readonly class?: string } = {},
) =>
  TableHead(h)
    .key(label)
    .class("h-8", options.class)
    .children(options.end === true ? End(h, [label]) : label);

export const AttentionClear = <M>(h: Html.H<M>) =>
  h.div
    .class("flex h-12 items-center gap-3 rounded-xl border bg-card px-4 text-sm")
    .children(
      Icon(h, CheckmarkCircle02Icon)
        .attr("aria-hidden", "true")
        .class("size-4 shrink-0 text-success"),
      h.p
        .class("min-w-0 truncate")
        .children(
          "All clear",
          h.span
            .class("text-muted-foreground")
            .children(" · Stock covers expected demand for every product."),
        ),
      h.div
        .class("ms-auto shrink-0")
        .children(ViewAll(h, { href: restockHref(), label: "Restock plan" })),
    );

export const AttentionFeed = <M>(
  h: Html.H<M>,
  options: { readonly class?: string; readonly summary: InsightsSummary },
) => {
  const { summary } = options;
  const shown = summary.attention.slice(0, ATTENTION_LIMIT);
  const notes = summary.alerts.filter((alert) => alert.productId === null);
  return FrameCard(h, {
    title: "Needs attention",
    description:
      summary.attentionCount > 0 ? formatCount(summary.attentionCount, "product") : undefined,
    action: [ViewAll(h, { href: restockHref(), label: "Restock plan" })],
    flush: shown.length === 0,
    table: shown.length > 0,
    children: [
      shown.length === 0
        ? EmptyState(h, {
            description: "Stock covers expected demand for every product.",
            icon: CheckmarkCircle02Icon,
            title: "All clear",
          })
        : Table(h)
            .attr("aria-label", "Products that need restocking")
            .children(
              TableHeader(h).children(
                TableRow(h).children(
                  head(h, "Product"),
                  head(h, "Status"),
                  head(h, "Cover", { end: true }),
                  head(h, "Suggested order", { end: true }),
                  head(h, "Lost sales / day", { end: true }),
                  TableHead(h).class("h-8").children(h.span.class("sr-only").children("Actions")),
                ),
              ),
              TableBody(h).children(
                shown.map((insight) =>
                  TableRow(h)
                    .key(insight.productId)
                    .children(
                      TableCell(h)
                        .class("w-full")
                        .children(
                          h.div
                            .class("flex w-0 min-w-full items-center gap-1.5")
                            .children(
                              ProductLink(h, { name: insight.name, productId: insight.productId }),
                            ),
                        ),
                      TableCell(h).children(StatusBadge(h, insight.status)),
                      TableCell(h).children(End(h, [Muted(h, formatStockCover(insight))])),
                      TableCell(h).children(
                        End(h, [
                          insight.order === null ? Muted(h, EMPTY) : formatOrder(insight.order),
                        ]),
                      ),
                      TableCell(h).children(
                        End(h, [
                          insight.lostRevenuePerDay > 0
                            ? formatPrice(Math.round(insight.lostRevenuePerDay))
                            : Muted(h, EMPTY),
                        ]),
                      ),
                      TableCell(h).children(
                        h.div.class("relative z-10 -my-1 flex justify-end").children(
                          Button(h, {
                            element: h.a.attr(
                              "href",
                              AppRoute.print(
                                AppRoute.Product({
                                  params: { productId: insight.productId },
                                  search: { addStock: true },
                                }),
                              ),
                            ),
                            size: "icon-xs",
                            variant: "ghost",
                          })
                            .attrs({
                              "aria-label": `Add stock to ${insight.name}`,
                              title: "Add stock",
                            })
                            .children(Icon(h, PackageAdd01Icon).attr("aria-hidden", "true")),
                        ),
                      ),
                    ),
                ),
              ),
            ),
      ...notes.map((note) =>
        h.p
          .key(note.id)
          .class("border-t px-4 py-2.5 text-xs text-muted-foreground")
          .children(h.span.class("text-foreground").children(`${note.title}.`), ` ${note.detail}`),
      ),
    ],
  }).class(options.class);
};

export const StockHealth = <M>(h: Html.H<M>, summary: InsightsSummary) => {
  const tracked = HEALTH_ORDER.reduce((total, status) => total + summary.counts[status], 0);
  return FrameCard(h, {
    description: formatCount(tracked, "product"),
    flush: true,
    title: "Stock health",
    children: [
      h.div.class("flex flex-col gap-1 p-2").children(
        h.ul
          .attr("aria-label", "Products by stock status")
          .class("flex flex-col md:grid md:grid-cols-2 md:gap-x-6 lg:flex")
          .children(
            HEALTH_ORDER.map((status) => {
              const meta = STATUS_META[status];
              const count = summary.counts[status];
              return h.li
                .key(status)
                .class("relative flex h-8 items-center gap-3 rounded-md px-2 hover:bg-accent/40")
                .children(
                  h.a
                    .attr("href", restockHref(HEALTH_VIEW[status]))
                    .class(
                      "flex w-28 shrink-0 items-center gap-2 truncate text-sm outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring",
                    )
                    .children(StatusDot(h, status), meta.label),
                  InsightMeter(h, {
                    class: "max-w-60 flex-1",
                    label: `${meta.label}: ${formatCount(count, "product")}`,
                    max: tracked,
                    tone: meta.tone,
                    value: count,
                  }),
                  h.span
                    .class("w-12 shrink-0 text-right text-sm tabular-nums")
                    .children(formatNumber(count)),
                );
            }),
          ),
        summary.counts.inactive > 0
          ? h.p
              .class("px-2 text-xs text-muted-foreground tabular-nums")
              .children(`${formatCount(summary.counts.inactive, "product")} not stocked yet`)
          : null,
        summary.inventory.reorderCount > 0
          ? h.p
              .class("px-2 pb-1 text-xs text-muted-foreground tabular-nums")
              .children(
                `${formatCount(summary.inventory.reorderCount, "product")} to order${
                  summary.inventory.reorderCost > 0
                    ? ` · about ${formatPrice(summary.inventory.reorderCost)}`
                    : ""
                }`,
              )
          : null,
      ),
    ],
  });
};

const ChartLegend = <M>(h: Html.H<M>, items: ReadonlyArray<readonly [string, string]>) =>
  h.span
    .class("flex items-center gap-3 text-xs text-muted-foreground")
    .children(
      items.map(([label, swatch]) =>
        h.span
          .key(label)
          .class("flex items-center gap-1.5")
          .children(h.span.attr("aria-hidden", "true").class(swatch), label),
      ),
    );

export const RevenueTrend = <M>(
  h: Html.H<M>,
  options: { readonly class?: string; readonly period: SalesPeriod },
) => {
  const { period } = options;
  return FrameCard(h, {
    title: "Revenue",
    flush: true,
    action: [
      ChartLegend(h, [
        [`Last ${period.days} days`, "size-2 rounded-xs bg-chart-1"],
        ["Previous period", "h-0 w-3 border-t border-dashed border-muted-foreground"],
      ]),
    ],
    children: [
      period.series.every((day) => day.revenue === 0 && day.previousRevenue === 0)
        ? EmptyState(h, {
            description: "Revenue shows up here once you record sales.",
            icon: ChartLineData02Icon,
            title: `No sales in the last ${period.days} days`,
          })
        : h.div.class("px-4 py-3").children(
            Chart(h, {
              ariaLabel: `Daily revenue over the last ${period.days} days compared with the period before`,
              class: "aspect-auto h-40 w-full",
              definition: revenueTrendDefinition(period.series),
              height: REVENUE_CHART_HEIGHT,
            }),
          ),
    ],
  }).class(options.class);
};

const TrendIcon = <M>(h: Html.H<M>, trend: TopProduct["trend"]) => {
  if (trend === "rising") {
    return Icon(h, ArrowUp01Icon)
      .attr("aria-label", "Selling faster")
      .class("size-3.5 shrink-0 text-success-foreground");
  }
  if (trend === "falling") {
    return Icon(h, ArrowDown01Icon)
      .attr("aria-label", "Selling slower")
      .class("size-3.5 shrink-0 text-destructive-foreground");
  }
  return null;
};

export const TopSellers = <M>(h: Html.H<M>, period: SalesPeriod) => {
  const products = period.topProducts.slice(0, 7);
  const topShare = products[0]?.share ?? 1;
  return FrameCard(h, {
    title: "Top sellers",
    description: `Last ${period.days} days`,
    flush: products.length === 0,
    table: products.length > 0,
    children: [
      products.length === 0
        ? EmptyState(h, {
            description: "Record a sale and leaders show up here.",
            icon: PackageIcon,
            title: "No sales yet",
          })
        : Table(h)
            .attr("aria-label", "Top sellers")
            .children(
              TableHeader(h).children(
                TableRow(h).children(
                  head(h, "Product"),
                  head(h, "Units", { end: true }),
                  head(h, "Revenue", { end: true }),
                  head(h, "Share", { end: true }),
                ),
              ),
              TableBody(h).children(
                products.map((product) =>
                  TableRow(h)
                    .key(product.productId)
                    .children(
                      TableCell(h)
                        .class("w-full")
                        .children(
                          h.div
                            .class("flex w-0 min-w-full items-center gap-1.5")
                            .children(
                              ProductLink(h, { name: product.name, productId: product.productId }),
                              TrendIcon(h, product.trend),
                            ),
                        ),
                      TableCell(h).children(End(h, [Muted(h, formatNumber(product.units))])),
                      TableCell(h).children(End(h, [formatPrice(product.revenue)])),
                      TableCell(h).children(
                        h.div.class("flex items-center justify-end gap-2").children(
                          InsightMeter(h, {
                            class: "w-16",
                            label: `${product.name}: ${formatShare(product.share)} of product revenue`,
                            max: topShare,
                            value: product.share,
                          }),
                          h.span
                            .class("w-9 text-right text-muted-foreground tabular-nums")
                            .children(formatShare(product.share)),
                        ),
                      ),
                    ),
                ),
              ),
            ),
    ],
  });
};

export const SalesRhythm = <M>(h: Html.H<M>, summary: InsightsSummary) => {
  const peakWeekday = summary.sales.weekdays.reduce(
    (best, day) => (day.revenue > best.revenue ? day : best),
    { weekday: -1, revenue: 0 },
  );
  const peakHour = summary.sales.peakHour;
  const busiestHours = [...summary.sales.hours]
    .filter((entry) => entry.invoices > 0)
    .sort((left, right) => right.invoices - left.invoices)
    .slice(0, 3);
  return FrameCard(h, {
    title: "Sales rhythm",
    flush: true,
    description:
      peakWeekday.weekday < 0
        ? "Last 8 weeks"
        : `Busiest on ${WEEKDAY_SHORT[peakWeekday.weekday]}${
            peakHour === null ? "" : `, peaks around ${formatHour(peakHour)}`
          }`,
    children: [
      peakWeekday.weekday < 0
        ? EmptyState(h, {
            description: "Weekday and hourly patterns appear after a few weeks of sales.",
            icon: ChartLineData02Icon,
            title: "Not enough sales yet",
          })
        : h.div.class("flex flex-col gap-2 px-4 py-3").children(
            Chart(h, {
              ariaLabel: "Average revenue by weekday over the last eight weeks",
              class: "aspect-auto h-32 w-full",
              definition: weekdayDefinition(summary.sales.weekdays),
              height: WEEKDAY_CHART_HEIGHT,
            }),
            busiestHours.length === 0
              ? null
              : h.div.class("flex flex-col").children(
                  h.span.class("pb-1 text-xs text-muted-foreground").children("Busiest hours"),
                  h.ul
                    .attr("aria-label", "Busiest hours")
                    .class("flex flex-col")
                    .children(
                      busiestHours.map((entry) =>
                        h.li
                          .key(String(entry.hour))
                          .class("flex h-7 items-center gap-3 text-sm")
                          .children(
                            h.span
                              .class("w-14 shrink-0 tabular-nums")
                              .children(formatHour(entry.hour)),
                            InsightMeter(h, {
                              class: "flex-1",
                              label: `${formatHour(entry.hour)}: ${formatCount(entry.invoices, "sale")}`,
                              max: busiestHours[0]?.invoices ?? 1,
                              value: entry.invoices,
                            }),
                            h.span
                              .class("w-20 shrink-0 text-right text-muted-foreground tabular-nums")
                              .children(formatCount(entry.invoices, "sale")),
                          ),
                      ),
                    ),
                ),
          ),
    ],
  });
};

export const ExpiringSoon = <M>(h: Html.H<M>, summary: InsightsSummary) => {
  const batches = summary.expiring.slice(0, 6);
  return FrameCard(h, {
    title: "Expiring soon",
    description: `Within ${formatCount(summary.policy.expiryWarningDays, "day")}`,
    flush: batches.length === 0,
    table: batches.length > 0,
    children: [
      batches.length === 0
        ? EmptyState(h, {
            description: "No stocked batch expires inside the warning window.",
            icon: CheckmarkCircle02Icon,
            title: "Nothing expiring",
          })
        : Table(h)
            .attr("aria-label", "Expiring batches")
            .children(
              TableHeader(h).children(
                TableRow(h).children(
                  head(h, "Product", { class: "min-w-40" }),
                  head(h, "Batch"),
                  head(h, "Units", { end: true }),
                  head(h, "At risk", { end: true }),
                  head(h, "Expires", { end: true }),
                ),
              ),
              TableBody(h).children(
                batches.map((batch) =>
                  TableRow(h)
                    .key(`${batch.productId}-${batch.batchNumber ?? batch.expiresAt}`)
                    .children(
                      TableCell(h)
                        .class("w-full")
                        .children(
                          h.div
                            .class("flex w-0 min-w-full items-center gap-1.5")
                            .children(
                              ProductLink(h, { name: batch.name, productId: batch.productId }),
                            ),
                        ),
                      TableCell(h).children(
                        h.span
                          .attr("title", batch.batchNumber ?? undefined)
                          .class("block max-w-40 truncate text-muted-foreground")
                          .children(batch.batchNumber ?? EMPTY),
                      ),
                      TableCell(h).children(End(h, [formatNumber(batch.units)])),
                      TableCell(h).children(
                        End(h, [
                          batch.atRiskUnits > 0
                            ? h.span
                                .class("text-warning-foreground")
                                .children(formatNumber(batch.atRiskUnits))
                            : Muted(h, EMPTY),
                        ]),
                      ),
                      TableCell(h).children(End(h, [Muted(h, formatDate(batch.expiresAt))])),
                    ),
                ),
              ),
            ),
    ],
  });
};
