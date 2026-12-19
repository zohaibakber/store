import type { VariantProps } from "class-variance-authority";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { AlertDialogParts } from "effect/ui/kit";

import {
  modalBackdrop,
  modalDescription,
  modalFooter,
  modalPopup,
  modalPopupBottomStick,
  modalTitle,
  modalViewport,
  modalViewportBottomStick,
  resolveOverlayChildren,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { AlertDialog } from "effect/ui/kit";
export type { AlertDialogParts } from "effect/ui/kit";

export const AlertDialogPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  alertDialog: AlertDialogParts,
  options: { readonly children: C | (() => C); readonly bottomStickOnMobile?: boolean },
) => {
  const { children, bottomStickOnMobile = true } = options;
  return alertDialog
    .portal(h.div)
    ?.children(
      alertDialog.backdrop(slot(h.div, "alert-dialog-backdrop", modalBackdrop)),
      alertDialog
        .viewport(
          slot(
            h.div,
            "alert-dialog-viewport",
            modalViewport,
            bottomStickOnMobile && modalViewportBottomStick,
          ),
        )
        .children(
          alertDialog
            .popup(
              slot(
                h.div,
                "alert-dialog-popup",
                modalPopup,
                bottomStickOnMobile && modalPopupBottomStick,
              ),
            )
            .children(resolveOverlayChildren(children)),
        ),
    );
};

export const AlertDialogHeader = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "alert-dialog-header",
    "flex flex-col gap-2 p-6 text-center max-sm:pb-4 sm:text-left",
  );

export const AlertDialogFooter = <M>(
  h: Html.H<M>,
  options: VariantProps<typeof modalFooter> = {},
) => slot(h.div, "alert-dialog-footer", modalFooter(options));

export const AlertDialogTitle = <M>(h: Html.H<M>, alertDialog: AlertDialogParts) =>
  alertDialog.title(slot(h.h2, "alert-dialog-title", modalTitle));

export const AlertDialogDescription = <M>(h: Html.H<M>, alertDialog: AlertDialogParts) =>
  alertDialog.description(slot(h.p, "alert-dialog-description", modalDescription));
