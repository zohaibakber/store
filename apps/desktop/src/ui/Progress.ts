import type { Html } from "effect/ui/html";
import { Progress as KitProgress, type ProgressProps } from "effect/ui/kit";

import { slot } from "@/ui/Slot";

export const Progress = <M>(
  h: Html.H<M>,
  options: { readonly key: string; readonly label: string; readonly props: ProgressProps },
) =>
  KitProgress(h, {
    key: options.key,
    props: options.props,
    view: (progress) =>
      slot(progress.root(h.div.attr("aria-label", options.label)), "progress", "w-full").children(
        slot(
          progress.track(h.div),
          "progress-track",
          "block h-1.5 w-full overflow-hidden rounded-full bg-input",
        ).children(
          slot(
            progress.indicator(h.div),
            "progress-indicator",
            "bg-primary transition-[width] duration-500",
          ),
        ),
      ),
  });
