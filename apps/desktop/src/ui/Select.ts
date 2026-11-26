import type { View } from "@effect/ui";
import { Select as KitSelect } from "@effect/ui-kit";
import type * as Component from "@effect/ui/Component";
import type { Html } from "@effect/ui/html";
import { ArrowDown01Icon, ArrowUp01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { cva, type VariantProps } from "class-variance-authority";

import { Icon } from "@/components/Icon";
import {
  checkIcon,
  listGroupLabel,
  listIcons,
  listItem,
  listSeparator,
  popupReset,
} from "@/ui/OverlayStyle";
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

export const selectTriggerVariants = cva(
  "relative inline-flex min-h-9 w-full min-w-36 items-center justify-between gap-2 rounded-lg border border-input bg-background px-[calc(--spacing(3)-1px)] text-left text-base text-foreground shadow-xs/5 ring-ring/24 transition-shadow outline-none select-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:border-ring focus-visible:ring-[3px] aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/16 sm:min-h-8 sm:text-sm dark:bg-input/32 dark:not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:aria-invalid:ring-destructive/24 pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 data-disabled:pointer-events-none data-disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [[data-disabled],:focus-visible,[aria-invalid],[data-pressed]]:shadow-none",
  {
    defaultVariants: { size: "default" },
    variants: {
      size: {
        default: "",
        lg: "min-h-10 sm:min-h-9",
        sm: "min-h-8 gap-1.5 px-[calc(--spacing(2.5)-1px)] sm:min-h-7",
      },
    },
  },
);

const triggerIcon = "-me-1 size-4.5 opacity-80 sm:size-4";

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
        .children(Icon(h, UnfoldMoreIcon).attr("class", triggerIcon)),
    );

export const SelectLabel = <M>(h: Html.H<M>, select: SelectParts) =>
  select.label(
    slot(
      h.div,
      "select-label",
      "inline-flex cursor-default items-center gap-2 text-base/4.5 font-medium text-foreground not-in-data-[slot=field]:mb-2 sm:text-sm/4",
    ),
  );

export const SelectPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly children: C },
) =>
  select.positioner(slot(h.div, "select-positioner", "z-50 select-none", popupReset)).children(
    select
      .popup(
        slot(
          h.div,
          "select-popup",
          "origin-(--transform-origin) text-foreground transition-[scale,opacity] duration-200 ease-out outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:duration-150 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100",
        ),
      )
      .children(
        select
          .scrollUpArrow({
            element: slot(
              h.div,
              "select-scroll-up-arrow",
              "top-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:top-px before:h-[200%] before:rounded-t-[calc(var(--radius-lg)-1px)] before:bg-linear-to-b before:from-popover before:from-50%",
            ),
          })
          ?.children(Icon(h, ArrowUp01Icon).attr("class", "relative size-4.5 sm:size-4")),
        h.div
          .class(
            "relative h-full min-w-(--anchor-width) rounded-lg border bg-popover shadow-lg/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
          )
          .children(
            select
              .list(slot(h.div, "select-list", "max-h-(--available-height) overflow-y-auto p-1"))
              .children(options.children),
          ),
        select
          .scrollDownArrow({
            element: slot(
              h.div,
              "select-scroll-down-arrow",
              "bottom-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:bottom-px before:h-[200%] before:rounded-b-[calc(var(--radius-lg)-1px)] before:bg-linear-to-t before:from-popover before:from-50%",
            ),
          })
          ?.children(Icon(h, ArrowDown01Icon).attr("class", "relative size-4.5 sm:size-4")),
      ),
  );

export const SelectItem = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly value: string; readonly children: C },
) =>
  select
    .item({
      element: slot(
        h.div,
        "select-item",
        "grid grid-cols-[1fr_1rem] gap-2",
        listItem,
        "in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)]",
        listIcons,
      ),
      value: options.value,
    })
    .children(
      select.itemText(h.div.class("col-start-1 row-start-1 min-w-0")).children(options.children),
      select
        .itemIndicator({ element: h.span.class("col-start-2 row-start-1"), value: options.value })
        ?.children(Icon(h, checkIcon)),
    );

export const SelectGroup = <M>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly group: string },
) => select.group({ element: slot(h.div, "select-group"), group: options.group });

export const SelectGroupLabel = <M>(
  h: Html.H<M>,
  select: SelectParts,
  options: { readonly group: string },
) =>
  select.groupLabel({
    element: slot(h.div, "select-group-label", listGroupLabel),
    group: options.group,
  });

export const SelectSeparator = <M>(h: Html.H<M>, select: SelectParts) =>
  select.separator(slot(h.div, "select-separator", listSeparator));
