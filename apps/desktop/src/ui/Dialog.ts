import { Cancel01Icon } from "@hugeicons/core-free-icons";
import type { View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import {
  modalBackdrop,
  modalClose,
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

export { Dialog, DialogTrigger } from "effect/ui/kit";

export type DialogParts = Component.Headless.Parts<typeof Dialog>;

export const dialogViewport =
  "fixed inset-0 z-50 grid grid-rows-[1fr_auto_3fr] justify-items-center p-4";

export const dialogSurface = `row-start-2 max-w-lg ${modalSurface} data-ending-style:scale-98 data-starting-style:scale-98`;

export const DialogPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  dialog: DialogParts,
  options: { readonly children: C | (() => C) },
) =>
  dialog.portal(h.div)?.children(
    dialog.backdrop(slot(h.div, "dialog-backdrop", modalBackdrop)),
    dialog.viewport(slot(h.div, "dialog-viewport", dialogViewport)).children(
      dialog.popup(slot(h.div, "dialog-popup", dialogSurface)).children(
        resolveOverlayChildren(options.children),
        Button(h, {
          element: dialog.close(h.button.attr("aria-label", "Close")),
          size: "icon-sm",
          variant: "ghost",
        })
          .class(modalClose)
          .children(Icon(h, Cancel01Icon)),
      ),
    ),
  );

export const DialogHeader = <M>(h: Html.H<M>) => slot(h.div, "dialog-header", modalHeader);

export const DialogFooter = <M>(h: Html.H<M>) => slot(h.div, "dialog-footer", modalFooter);

export const DialogTitle = <M>(h: Html.H<M>, dialog: DialogParts) =>
  dialog.title(slot(h.h2, "dialog-title", modalTitle));

export const DialogDescription = <M>(h: Html.H<M>, dialog: DialogParts) =>
  dialog.description(slot(h.p, "dialog-description", modalDescription));

export const DialogPanel = <M>(h: Html.H<M>) =>
  slot(h.div, "dialog-panel", modalPanel).forward((panel) =>
    h.div.class(modalScroller).children(panel),
  );
