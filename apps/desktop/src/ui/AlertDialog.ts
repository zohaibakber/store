import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { AlertDialogParts } from "effect/ui/kit";

import { dialogSurface, dialogViewport } from "@/ui/Dialog";
import {
  modalBackdrop,
  modalDescription,
  modalFooter,
  modalHeader,
  modalTitle,
  resolveOverlayChildren,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { AlertDialog } from "effect/ui/kit";
export type { AlertDialogParts } from "effect/ui/kit";

export const AlertDialogPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  alertDialog: AlertDialogParts,
  options: { readonly children: C | (() => C) },
) =>
  alertDialog
    .portal(h.div)
    ?.children(
      alertDialog.backdrop(slot(h.div, "alert-dialog-backdrop", modalBackdrop)),
      alertDialog
        .viewport(slot(h.div, "alert-dialog-viewport", dialogViewport))
        .children(
          alertDialog
            .popup(slot(h.div, "alert-dialog-popup", dialogSurface))
            .children(resolveOverlayChildren(options.children)),
        ),
    );

export const AlertDialogHeader = <M>(h: Html.H<M>) =>
  slot(h.div, "alert-dialog-header", modalHeader);

export const AlertDialogFooter = <M>(h: Html.H<M>) =>
  slot(h.div, "alert-dialog-footer", modalFooter);

export const AlertDialogTitle = <M>(h: Html.H<M>, alertDialog: AlertDialogParts) =>
  alertDialog.title(slot(h.h2, "alert-dialog-title", modalTitle));

export const AlertDialogDescription = <M>(h: Html.H<M>, alertDialog: AlertDialogParts) =>
  alertDialog.description(slot(h.p, "alert-dialog-description", modalDescription));
