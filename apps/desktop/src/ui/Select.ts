import { ArrowDown01Icon, ArrowUp01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { cva, type VariantProps } from "class-variance-authority";
import type { View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import type { Html } from "effect/ui/html";
import { Select as KitSelect } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { checkIcon, listItem, popupList, popupReset, popupSurface } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export type SelectParts = Component.Headless.Parts<typeof KitSelect>;

type SelectOptions<Msg, RV, RF> = Parameters<typeof KitSelect<Msg, RV, RF>>[1];

export const Select = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: SelectOptions<Msg, RV, RF>,
) =>
  KitSelect<Msg, RV, RF>(h, {
    ...options,
    props: {
      align: "start",
      alignItemWithTrigger: false,
      side: "bottom",
      sideOffset: 4,
      ...options.props,
    },
  });

const selectTriggerVariants = cva(
  "touch-target field inline-flex w-full min-w-24 items-center justify-between gap-2 text-left select-none",
  {
    defaultVariants: { size: "default" },
    variants: {
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2",
        inline: "h-7 min-w-0 border-transparent bg-transparent px-2",
      },
    },
  },
);

export const SelectTrigger = <M>(
  h: Html.H<M>,
  select: SelectParts,
  options: VariantProps<typeof selectTriggerVariants> = {},
) =>
  select
    .trigger(slot(h.button, "select-trigger", selectTriggerVariants(options)))
    .children(
      select.value(
        slot(h.span, "select-value", "flex-1 truncate data-placeholder:text-muted-foreground"),
      ),
      select
        .icon(slot(h.span, "select-icon"))
        .children(Icon(h, UnfoldMoreIcon, { class: "text-muted-foreground" })),
    );

export const SelectPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly children: C },
) =>
  select.positioner(slot(h.div, "select-positioner", "z-50 select-none", popupReset)).children(
    select
      .popup(
        slot(h.div, "select-popup", "origin-(--transform-origin) text-foreground outline-none"),
      )
      .children(
        select
          .scrollUpArrow({
            element: slot(
              h.div,
              "select-scroll-up-arrow",
              "top-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-0 before:rounded-t-lg before:bg-linear-to-b before:from-popover before:from-50%",
            ),
          })
          ?.children(Icon(h, ArrowUp01Icon, { class: "relative" })),
        h.div
          .class(`${popupSurface} min-w-(--anchor-width)`)
          .children(
            select
              .list(slot(h.div, "select-list", `w-full ${popupList}`))
              .children(options.children),
          ),
        select
          .scrollDownArrow({
            element: slot(
              h.div,
              "select-scroll-down-arrow",
              "bottom-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-0 before:rounded-b-lg before:bg-linear-to-t before:from-popover before:from-50%",
            ),
          })
          ?.children(Icon(h, ArrowDown01Icon, { class: "relative" })),
      ),
  );

export const SelectItem = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly value: string; readonly children: C },
) =>
  select
    .item({
      element: slot(h.div, "select-item", "grid grid-cols-[1fr_1rem] gap-2", listItem),
      value: options.value,
    })
    .children(
      select.itemText(h.div.class("col-start-1 row-start-1 min-w-0")).children(options.children),
      select
        .itemIndicator({ element: h.span.class("col-start-2 row-start-1"), value: options.value })
        ?.children(Icon(h, checkIcon)),
    );
