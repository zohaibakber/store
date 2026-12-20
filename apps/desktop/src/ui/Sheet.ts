import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { cva, type VariantProps } from "class-variance-authority";
import type { ClassValue } from "clsx";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import type { DialogParts } from "@/ui/Dialog";
import {
  modalBackdrop,
  modalDescription,
  modalTitle,
  resolveOverlayChildren,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { Dialog as Sheet, DialogTrigger as SheetTrigger } from "effect/ui/kit";

export type SheetParts = DialogParts;

type SheetSide = "right" | "left" | "top" | "bottom";
type SheetVariant = "default" | "inset";

const sheetViewport = cva("fixed inset-0 z-50 grid", {
  compoundVariants: [{ class: "sm:p-4", variant: "inset" }],
  defaultVariants: { side: "right", variant: "default" },
  variants: {
    side: {
      bottom: "grid grid-rows-[1fr_auto] pt-12",
      left: "flex justify-start",
      right: "flex justify-end",
      top: "grid grid-rows-[auto_1fr] pb-12",
    },
    variant: { default: "", inset: "" },
  },
});

const sheetPopup = cva(
  "relative flex max-h-full min-h-0 w-full min-w-0 flex-col bg-popover text-popover-foreground shadow-lg/5 transition-[opacity,translate] duration-200 ease-in-out will-change-transform not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 max-sm:before:hidden dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
  {
    compoundVariants: [
      {
        class:
          "before:hidden sm:rounded-2xl sm:border sm:before:rounded-[calc(var(--radius-2xl)-1px)] sm:[&_[data-slot=sheet-footer]]:rounded-b-[calc(var(--radius-2xl)-1px)]",
        variant: "inset",
      },
    ],
    defaultVariants: { side: "right", variant: "default" },
    variants: {
      side: {
        bottom:
          "row-start-2 border-t data-ending-style:translate-y-8 data-starting-style:translate-y-8",
        left: "w-[calc(100%-(--spacing(12)))] max-w-md border-e data-ending-style:-translate-x-8 data-starting-style:-translate-x-8",
        right:
          "col-start-2 w-[calc(100%-(--spacing(12)))] max-w-md border-s data-ending-style:translate-x-8 data-starting-style:translate-x-8",
        top: "border-b data-ending-style:-translate-y-8 data-starting-style:-translate-y-8",
      },
      variant: { default: "", inset: "" },
    },
  },
);

const sheetFooter = cva("flex flex-col-reverse gap-2 px-6 sm:flex-row sm:justify-end", {
  defaultVariants: { variant: "default" },
  variants: {
    variant: {
      bare: "pt-4 pb-6 in-[[data-slot=sheet-popup]:has([data-slot=sheet-panel])]:pt-3",
      default: "border-t bg-muted/72 py-4",
    },
  },
});

export const SheetPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  sheet: SheetParts,
  options: {
    readonly children: C | (() => C);
    readonly class?: ClassValue;
    readonly showCloseButton?: boolean;
    readonly side?: SheetSide;
    readonly variant?: SheetVariant;
  },
) => {
  const { children, showCloseButton = true, side, variant } = options;
  return sheet.portal(h.div)?.children(
    sheet.backdrop(slot(h.div, "sheet-backdrop", modalBackdrop)),
    sheet.viewport(slot(h.div, "sheet-viewport", sheetViewport({ side, variant }))).children(
      sheet
        .popup(slot(h.div, "sheet-popup", sheetPopup({ side, variant }), options.class))
        .children(
          resolveOverlayChildren(children),
          showCloseButton &&
            Button(h, {
              element: sheet.close(h.button.attr("aria-label", "Close")),
              size: "icon",
              variant: "ghost",
            })
              .class("absolute end-2 top-2")
              .children(Icon(h, Cancel01Icon)),
        ),
    ),
  );
};

export const SheetHeader = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "sheet-header",
    "flex flex-col gap-2 p-6 in-[[data-slot=sheet-popup]:has([data-slot=sheet-panel])]:pb-3 max-sm:pb-4",
  );

export const SheetFooter = <M>(h: Html.H<M>, options: VariantProps<typeof sheetFooter> = {}) =>
  slot(h.div, "sheet-footer", sheetFooter(options));

export const SheetTitle = <M>(h: Html.H<M>, sheet: SheetParts) =>
  sheet.title(slot(h.h2, "sheet-title", modalTitle));

export const SheetDescription = <M>(h: Html.H<M>, sheet: SheetParts) =>
  sheet.description(slot(h.p, "sheet-description", modalDescription));

export const SheetPanel = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "sheet-panel",
    "p-6 in-[[data-slot=sheet-popup]:has([data-slot=sheet-footer]:not(.border-t))]:pb-1 in-[[data-slot=sheet-popup]:has([data-slot=sheet-header])]:pt-1",
  ).forward((panel) => h.div.class("min-h-0 flex-1 overflow-y-auto").children(panel));
