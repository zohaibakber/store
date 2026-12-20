import type { ChartPoint, ChartTheme, ChartTooltipContent, ChartValue } from "@tanstack/charts";
import type { DomChartDefinition } from "@tanstack/charts";
import { mountChart } from "@tanstack/charts/dom";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Component, Mount } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";

import { slot } from "@/ui/Slot";

const CHART_HEIGHT = 224;

export const chartTheme = {
  background: "transparent",
  foreground: "var(--muted-foreground)",
  grid: "color-mix(in srgb, var(--border) 50%, transparent)",
} satisfies Partial<ChartTheme>;

export const chartTooltip = <TDatum>(
  content: (points: readonly ChartPoint<TDatum>[]) => ChartTooltipContent,
) => ({
  use: tooltip,
  portal,
  className: "ts-chart-tooltip",
  anchor: "group-center" as const,
  placement: "auto" as const,
  content,
});

const HostChart = Mount.make(
  "HostChart",
  {
    args: {
      ariaLabel: Schema.String,
      definition: Schema.Any,
      height: Schema.Number,
    },
  },
  (node: HTMLElement, first, changes) =>
    Effect.scoped(
      Effect.gen(function* () {
        const host = yield* Effect.acquireRelease(
          Effect.sync(() => mountChart(node, first)),
          (mounted) => Effect.sync(() => mounted.destroy()),
        );
        yield* Stream.runForEach(changes, (next) => Effect.sync(() => host.update(next)));
        return Component.noop;
      }),
    ),
);

export interface ChartOptions<
  TDatum = unknown,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
> {
  readonly definition: DomChartDefinition<TDatum, TXValue, TYValue>;
  readonly ariaLabel: string;
  readonly height?: number;
  readonly class?: string;
}

// Reserve the chart's box immediately. Only create the chart once it comes
// into view, and keep it while scrolling within the same page.
const ChartViewport = Html.component({
  name: "ChartViewport",
  model: Schema.Boolean,
  message: Schema.Boolean,
  restore: false,
}).make({
  init: () => false,
  update: ($, visible) => $.model || visible,
  parts: (p, visible) => ({
    visible,
    placeholder: p.part("div", (element) => element.onMount(HtmlMount.OnScreen({}))),
  }),
});

export const Chart = <
  M,
  TDatum,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
>(
  h: Html.H<M>,
  options: ChartOptions<TDatum, TXValue, TYValue>,
) =>
  ChartViewport(h, {
    key: options.ariaLabel,
    view: ({ visible, placeholder }) => {
      const box = slot(
        h.div,
        "chart",
        "flex aspect-video w-full justify-center text-xs",
        options.class,
      );
      return visible
        ? box.onMount(
            HostChart({
              ariaLabel: options.ariaLabel,
              definition: options.definition,
              height: options.height ?? CHART_HEIGHT,
            }),
          )
        : placeholder(box);
    },
  });
