import * as Predicate from "effect/Predicate";

import type { IconData } from "@/components/Icon";

export const resolveOverlayChildren = <C>(children: C | (() => C)): C =>
  Predicate.isFunction(children) ? children() : children;

export const overlaySurface =
  "rounded-lg border bg-popover text-sm text-foreground shadow-overlay outline-none";

export const popupSurface = `relative flex origin-(--transform-origin) ${overlaySurface}`;

export const popupList = "max-h-[min(var(--available-height),23rem)] overflow-y-auto p-1";

export const modalBackdrop =
  "fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0";

export const modalSurface = `relative flex max-h-full min-h-0 w-full min-w-0 flex-col ${overlaySurface} transition-[opacity,scale,translate] duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0`;

export const modalHeader = "flex flex-col gap-1 p-4 pe-12";

export const modalTitle = "text-lg font-medium";

export const modalDescription = "text-sm text-muted-foreground";

export const modalScroller = "min-h-0 flex-1 overflow-y-auto";

export const modalPanel = "px-4 pb-4";

export const modalFooter = "flex shrink-0 items-center justify-end gap-2 border-t px-4 py-3";

export const modalClose = "absolute inset-e-3 top-3";

export const checkIcon: IconData = [
  [
    "path",
    {
      d: "M5.252 12.7 10.2 18.63 18.748 5.37",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      strokeWidth: 2,
    },
  ],
];

export const popupReset = "overflow-visible bg-transparent text-inherit";

export const listItem =
  "min-h-8 cursor-default items-center rounded-md px-2 py-1 text-sm outline-none select-none data-highlighted:bg-accent data-disabled:pointer-events-none data-disabled:opacity-64";

export const listGroupLabel = "px-2 py-1 text-xs font-medium text-muted-foreground";

export const listSeparator = "-mx-1 my-1 h-px bg-border";

export const listEmpty = "text-center text-muted-foreground not-empty:p-2 text-sm";

export const inputAction =
  "touch-target focus-ring absolute inset-e-1 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground";
