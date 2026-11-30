import { cva } from "class-variance-authority";

import type { IconData } from "@/components/Icon";

export const modalBackdrop =
  "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0";

export const modalViewport =
  "fixed inset-0 z-50 grid grid-rows-[1fr_auto_3fr] justify-items-center p-4";

export const modalViewportBottomStick = "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12";

export const modalPopup =
  "relative row-start-2 flex max-h-full min-h-0 w-full max-w-lg min-w-0 origin-center flex-col rounded-2xl border bg-popover text-popover-foreground opacity-[calc(1-var(--nested-dialogs))] shadow-lg/5 transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 sm:scale-[calc(1-0.1*var(--nested-dialogs))] sm:data-ending-style:scale-98 sm:data-starting-style:scale-98 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]";

export const modalPopupBottomStick =
  "max-sm:max-w-none max-sm:origin-bottom max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 max-sm:before:hidden max-sm:before:rounded-none max-sm:data-ending-style:translate-y-4 max-sm:data-starting-style:translate-y-4";

export const modalTitle = "font-heading text-lg leading-none font-medium";

export const modalDescription = "text-sm text-muted-foreground";

export const modalFooter = cva(
  "flex flex-col-reverse gap-2 px-6 sm:flex-row sm:justify-end sm:rounded-b-[calc(var(--radius-2xl)-1px)]",
  {
    defaultVariants: { variant: "default" },
    variants: {
      variant: {
        bare: "pt-4 pb-6",
        default: "border-t bg-muted/72 py-4",
      },
    },
  },
);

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

export const popupSurface =
  "relative rounded-lg border bg-popover shadow-lg/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]";

export const listItem =
  "min-h-8 cursor-default items-center rounded-sm px-2 py-1 text-base outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground sm:min-h-7 sm:text-sm data-disabled:pointer-events-none data-disabled:opacity-64";

export const listIcons =
  "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4";

export const listGroupLabel = "px-2 py-1.5 text-xs font-medium text-muted-foreground";

export const listSeparator = "mx-2 my-1 h-px bg-border";

export const listEmpty = "text-center text-base text-muted-foreground not-empty:p-2 sm:text-sm";

export const inputAction =
  "absolute top-1/2 inline-flex size-8 shrink-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border border-transparent opacity-80 transition-opacity outline-none hover:opacity-100 sm:size-7 pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4";
