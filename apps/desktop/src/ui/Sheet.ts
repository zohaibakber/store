import type { ClassValue } from "clsx";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { DialogParts } from "@/ui/Dialog";
import {
  modalBackdrop,
  modalDescription,
  modalFooter,
  modalHeader,
  modalPanel,
  modalScroller,
  modalSurface,
  modalTitle,
  resolveOverlayChildren,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { Dialog as Sheet, DialogTrigger as SheetTrigger } from "effect/ui/kit";

export type SheetParts = DialogParts;

export const SheetPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  sheet: SheetParts,
  options: { readonly children: C | (() => C); readonly class?: ClassValue },
) =>
  sheet
    .portal(h.div)
    ?.children(
      sheet.backdrop(slot(h.div, "sheet-backdrop", modalBackdrop)),
      sheet
        .viewport(slot(h.div, "sheet-viewport", "fixed inset-0 z-50 flex justify-end p-2"))
        .children(
          sheet
            .popup(
              slot(
                h.div,
                "sheet-popup",
                `max-w-md ${modalSurface} data-ending-style:translate-x-8 data-starting-style:translate-x-8`,
                options.class,
              ),
            )
            .children(resolveOverlayChildren(options.children)),
        ),
    );

export const SheetHeader = <M>(h: Html.H<M>) => slot(h.div, "sheet-header", modalHeader);

export const SheetFooter = <M>(h: Html.H<M>) => slot(h.div, "sheet-footer", modalFooter);

export const SheetTitle = <M>(h: Html.H<M>, sheet: SheetParts) =>
  sheet.title(slot(h.h2, "sheet-title", modalTitle));

export const SheetDescription = <M>(h: Html.H<M>, sheet: SheetParts) =>
  sheet.description(slot(h.p, "sheet-description", modalDescription));

export const SheetPanel = <M>(h: Html.H<M>) =>
  slot(h.div, "sheet-panel", modalPanel).forward((panel) =>
    h.div.class(modalScroller).children(panel),
  );
