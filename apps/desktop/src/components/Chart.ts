import { Component, Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { ChartPoint, ChartTheme, ChartTooltipContent, ChartValue } from "@tanstack/charts";
import type { DomChartDefinition } from "@tanstack/charts";
import { mountChart } from "@tanstack/charts/dom";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { slot } from "@/ui/Slot";

export const CHART_HEIGHT = 224;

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

const HostChart = Mount.makeStream(
  "HostChart",
  {
    args: {
      ariaLabel: Schema.String,
      definition: Schema.Any,
      height: Schema.Number,
    },
  },
  (node: HTMLElement, first, changes) =>
    Stream.callback<typeof Component.noop>(
      Effect.fnUntraced(function* () {
        const host = yield* Effect.acquireRelease(
          Effect.sync(() => mountChart(node, first)),
          (mounted) => Effect.sync(() => mounted.destroy()),
        );
        yield* Stream.runForEach(changes, (next) => Effect.sync(() => host.update(next))).pipe(
          Effect.forkScoped,
        );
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

export const Chart = <
  M,
  TDatum,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
>(
  h: Html.H<M>,
  options: ChartOptions<TDatum, TXValue, TYValue>,
) =>
  slot(
    h.div.onMount(
      HostChart({
        ariaLabel: options.ariaLabel,
        definition: options.definition,
        height: options.height ?? CHART_HEIGHT,
      }),
    ),
    "chart",
    "flex aspect-video w-full justify-center text-xs",
    options.class,
  );
