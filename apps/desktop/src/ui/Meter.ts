import type { Component, View } from "@effect/ui";
import { Meter as KitMeter, type MeterProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

type KitMeterParts = Component.Headless.Parts<typeof KitMeter>;

const styled = <M>(h: Html.H<M>, meter: KitMeterParts) => ({
  label: slot(meter.label(h.span), "meter-label", "text-sm font-medium text-foreground"),
  track: slot(meter.track(h.div), "meter-track", "block h-2 w-full overflow-hidden bg-input"),
  indicator: slot(
    meter.indicator(h.div),
    "meter-indicator",
    "bg-primary transition-all duration-500",
  ),
  value: slot(meter.value(h.span), "meter-value", "text-sm text-foreground tabular-nums"),
});

export type MeterParts<M> = ReturnType<typeof styled<M>>;

export interface MeterOptions<M, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props: MeterProps;
  readonly element?:
    | Html.Element<M, never, Html.EventsOf<"div">, HTMLDivElement, "div">
    | undefined;
  readonly view?: ((meter: MeterParts<M>) => C) | undefined;
}

export const Meter = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: MeterOptions<M, C>,
) =>
  KitMeter(h, {
    key: options.key,
    props: options.props,
    view: (meter) => {
      const parts = styled(h, meter);
      return slot(
        meter.root(options.element ?? h.div),
        "meter",
        "flex w-full flex-col gap-2",
      ).children(options.view?.(parts) ?? parts.track.children(parts.indicator));
    },
  });
