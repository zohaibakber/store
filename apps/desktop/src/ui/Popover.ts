import type { View } from "@effect/ui";
import { Popover as KitPopover } from "@effect/ui-kit";
import type * as Component from "@effect/ui/Component";
import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { popupReset } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { PopoverTrigger } from "@effect/ui-kit";

export type PopoverParts = Component.Headless.Parts<typeof KitPopover>;

type PopoverOptions<Msg, RV, RF> = Parameters<typeof KitPopover<Msg, RV, RF>>[1];

export const Popover = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: PopoverOptions<Msg, RV, RF>,
) =>
  KitPopover<Msg, RV, RF>(h, {
    ...options,
    props: { align: "center", sideOffset: 4, ...options.props },
  });

export const PopoverPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  popover: PopoverParts,
  options: { readonly children: C; readonly tooltipStyle?: boolean; readonly class?: ClassValue },
) => {
  const { children, tooltipStyle = false } = options;
  return popover
    .portal(h.dialog)
    ?.children(
      popover
        .positioner(
          slot(
            h.div,
            "popover-positioner",
            "z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none",
            popupReset,
          ),
        )
        .children(
          popover
            .popup(
              slot(
                h.div,
                "popover-popup",
                "relative flex h-(--popup-height,auto) w-(--popup-width,auto) origin-(--transform-origin) rounded-lg border bg-popover text-popover-foreground shadow-lg/5 transition-[width,height,scale,opacity] outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] has-data-[slot=calendar]:rounded-xl has-data-[slot=calendar]:before:rounded-[calc(var(--radius-xl)-1px)] data-starting-style:scale-98 data-starting-style:opacity-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
                tooltipStyle &&
                  "w-fit rounded-md text-xs text-balance shadow-md/5 before:rounded-[calc(var(--radius-md)-1px)]",
                options.class,
              ),
            )
            .children(
              popover
                .viewport(
                  slot(
                    h.div,
                    "popover-viewport",
                    "relative size-full max-h-(--available-height) overflow-clip px-(--viewport-inline-padding) py-4 [--viewport-inline-padding:--spacing(4)] has-data-[slot=calendar]:p-2 **:data-current:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-current:opacity-100 **:data-current:transition-opacity **:data-current:data-ending-style:opacity-0 data-instant:transition-none **:data-previous:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:opacity-100 **:data-previous:transition-opacity **:data-previous:data-ending-style:opacity-0 **:data-current:data-starting-style:opacity-0 **:data-previous:data-starting-style:opacity-0",
                    tooltipStyle
                      ? "py-1 [--viewport-inline-padding:--spacing(2)]"
                      : "not-data-transitioning:overflow-y-auto",
                  ),
                )
                .children(children),
            ),
        ),
    );
};

export const PopoverTitle = <M>(h: Html.H<M>, popover: PopoverParts) =>
  popover.title(slot(h.h2, "popover-title", "text-lg leading-none font-medium"));

export const PopoverDescription = <M>(h: Html.H<M>, popover: PopoverParts) =>
  popover.description(slot(h.p, "popover-description", "text-sm text-muted-foreground"));

export const PopoverClose = <M>(h: Html.H<M>, popover: PopoverParts) =>
  popover.close(slot(h.button, "popover-close"));
