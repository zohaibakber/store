import type { Component, View } from "@effect/ui";
import { Progress as KitProgress, type ProgressProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

type KitProgressParts = Component.Headless.Parts<typeof KitProgress>;

const styled = <M>(h: Html.H<M>, progress: KitProgressParts) => ({
  label: slot(progress.label(h.span), "progress-label", "text-sm font-medium"),
  track: slot(
    progress.track(h.div),
    "progress-track",
    "block h-1.5 w-full overflow-hidden rounded-full bg-input",
  ),
  indicator: slot(
    progress.indicator(h.div),
    "progress-indicator",
    "bg-primary transition-all duration-500",
  ),
  value: slot(progress.value(h.span), "progress-value", "font-mono text-sm tabular-nums"),
});

export type ProgressParts<M> = ReturnType<typeof styled<M>>;

export interface ProgressOptions<M, R, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props: ProgressProps;
  readonly element?: Html.Element<M, R, Html.EventsOf<"div">, HTMLDivElement, "div"> | undefined;
  readonly view?: ((progress: ProgressParts<M>) => C) | undefined;
}

export const Progress = <M, R = never, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: ProgressOptions<M, R, C>,
) =>
  KitProgress(h, {
    key: options.key,
    props: options.props,
    view: (progress) => {
      const parts = styled(h, progress);
      return slot(
        progress.root(options.element ?? h.div),
        "progress",
        "flex w-full flex-col gap-2",
      ).children(options.view?.(parts) ?? parts.track.children(parts.indicator));
    },
  });
