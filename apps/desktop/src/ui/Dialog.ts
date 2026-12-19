import { Cancel01Icon } from "@hugeicons/core-free-icons";
import type { VariantProps } from "class-variance-authority";
import type { View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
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

export { Dialog, DialogTrigger } from "effect/ui/kit";

export type DialogParts = Component.Headless.Parts<typeof Dialog>;

export const DialogPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  dialog: DialogParts,
  options: {
    readonly children: C | (() => C);
    readonly showCloseButton?: boolean;
    readonly bottomStickOnMobile?: boolean;
  },
) => {
  const { children, showCloseButton = true, bottomStickOnMobile = true } = options;
  return dialog.portal(h.div)?.children(
    dialog.backdrop(slot(h.div, "dialog-backdrop", modalBackdrop)),
    dialog
      .viewport(
        slot(
          h.div,
          "dialog-viewport",
          modalViewport,
          bottomStickOnMobile && modalViewportBottomStick,
        ),
      )
      .children(
        dialog
          .popup(
            slot(h.div, "dialog-popup", modalPopup, bottomStickOnMobile && modalPopupBottomStick),
          )
          .children(
            resolveOverlayChildren(children),
            showCloseButton &&
              Button(h, {
                element: dialog.close(h.button.attr("aria-label", "Close")),
                size: "icon",
                variant: "ghost",
              })
                .class("absolute inset-e-2 top-2")
                .children(Icon(h, Cancel01Icon)),
          ),
      ),
  );
};

export const DialogHeader = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "dialog-header",
    "flex flex-col gap-2 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-3 max-sm:pb-4",
  );

export const DialogFooter = <M>(h: Html.H<M>, options: VariantProps<typeof modalFooter> = {}) =>
  slot(
    h.div,
    "dialog-footer",
    modalFooter(options),
    options.variant === "bare" &&
      "in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-3",
  );

export const DialogTitle = <M>(h: Html.H<M>, dialog: DialogParts) =>
  dialog.title(slot(h.h2, "dialog-title", modalTitle));

export const DialogDescription = <M>(h: Html.H<M>, dialog: DialogParts) =>
  dialog.description(slot(h.p, "dialog-description", modalDescription));

export const DialogPanel = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "dialog-panel",
    "p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-footer]:not(.border-t))]:pb-1 in-[[data-slot=dialog-popup]:has([data-slot=dialog-header])]:pt-1",
  ).forward((panel) => h.div.class("min-h-0 flex-1 overflow-y-auto").children(panel));
