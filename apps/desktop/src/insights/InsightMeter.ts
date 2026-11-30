import type { Html } from "@effect/ui/html";

import type { Tone } from "@/components/insights/presentation";
import { Meter } from "@/ui/Meter";

export type MeterTone = Tone | "chart";

const INDICATOR = {
  error: "**:data-[slot=meter-indicator]:bg-destructive",
  warning: "**:data-[slot=meter-indicator]:bg-warning",
  info: "**:data-[slot=meter-indicator]:bg-info",
  success: "**:data-[slot=meter-indicator]:bg-success",
  secondary: "**:data-[slot=meter-indicator]:bg-muted-foreground/64",
  chart: "**:data-[slot=meter-indicator]:bg-chart-1",
} satisfies Record<MeterTone, string>;

export const InsightMeter = <M>(
  h: Html.H<M>,
  options: {
    readonly key?: string;
    readonly class?: string;
    readonly label: string;
    readonly max: number;
    readonly tone?: MeterTone;
    readonly value: number;
  },
) => {
  const bound = options.max > 0 ? options.max : 1;
  return h.div.class("min-w-0", INDICATOR[options.tone ?? "chart"], options.class).children(
    Meter(h, {
      element: h.div.attr("aria-label", options.label),
      props: { max: bound, min: 0, value: Math.min(Math.max(options.value, 0), bound) },
    }),
  );
};
