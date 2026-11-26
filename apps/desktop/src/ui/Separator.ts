import { Separator as KitSeparator } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { slot } from "@/ui/Slot";

export const Separator = <M>(
  h: Html.H<M>,
  options: {
    readonly orientation?: "horizontal" | "vertical" | undefined;
    readonly class?: ClassValue;
  } = {},
) =>
  slot(
    KitSeparator(h, { props: { orientation: options.orientation } }),
    "separator",
    "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:not-[[class^='h-']]:not-[[class*='_h-']]:self-stretch",
    options.class,
  );
