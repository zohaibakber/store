import type { ClassValue } from "clsx";
import type { Html } from "effect/ui/html";
import { Meter as KitMeter } from "effect/ui/kit";

import type { Tone } from "@/insights/presentation";
import { slot } from "@/ui/Slot";

const TONE = {
  chart: "bg-chart-1",
  error: "bg-destructive",
  info: "bg-info",
  neutral: "bg-muted-foreground/64",
  success: "bg-success",
  warning: "bg-warning",
} satisfies Record<Tone | "chart", string>;

/** How much of a whole something is. For work that is under way, use `Progress`. */
export const Meter = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly class?: ClassValue;
    readonly label: string;
    readonly max: number;
    readonly tone?: keyof typeof TONE;
    readonly value: number;
  },
) =>
  KitMeter(h, {
    key: options.key,
    props: { max: options.max > 0 ? options.max : 1, min: 0, value: options.value },
    view: (meter) =>
      slot(
        meter.root(h.div.attr("aria-label", options.label)),
        "meter",
        "min-w-0",
        options.class,
      ).children(
        slot(
          meter.track(h.div),
          "meter-track",
          "block h-1.5 w-full overflow-hidden rounded-full bg-input",
        ).children(slot(meter.indicator(h.div), "meter-indicator", TONE[options.tone ?? "chart"])),
      ),
  });
