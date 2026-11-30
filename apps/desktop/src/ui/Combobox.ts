import type { View } from "@effect/ui";
import { Combobox as KitCombobox, type InputElement } from "@effect/ui-kit";
import type * as Component from "@effect/ui/Component";
import type { Html } from "@effect/ui/html";
import { Cancel01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { InputShell, type InputShellSize } from "@/ui/InputShell";
import {
  checkIcon,
  inputAction,
  listEmpty,
  listGroupLabel,
  listIcons,
  listItem,
  popupReset,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export type ComboboxParts = Component.Headless.Parts<typeof KitCombobox>;

type ComboboxOptions<Msg, RV, RF> = Parameters<typeof KitCombobox<Msg, RV, RF>>[1];

export const Combobox = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: ComboboxOptions<Msg, RV, RF>,
) =>
  KitCombobox<Msg, RV, RF>(h, {
    ...options,
    props: { align: "start", side: "bottom", sideOffset: 4, ...options.props },
  });

export const ComboboxInput = <M>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: {
    readonly size?: InputShellSize;
    readonly showTrigger?: boolean;
    readonly showClear?: boolean;
    readonly startAddon?: View.Input<M>;
    readonly label?: string;
    readonly placeholder?: string;
    readonly element?: InputElement<M, never>;
  } = {},
) => {
  const {
    label,
    placeholder,
    showClear = false,
    showTrigger = true,
    size = "default",
    startAddon,
  } = options;
  const actionEnd = size === "sm" ? "inset-e-0" : "inset-e-0.5";
  return combobox
    .inputGroup(
      slot(
        h.div,
        "combobox-input-group",
        "relative w-full text-foreground not-has-[>*.w-full]:w-fit has-disabled:opacity-64",
      ),
    )
    .children(
      startAddon !== undefined &&
        h.div
          .attr("aria-hidden", "true")
          .attr("data-slot", "combobox-start-addon")
          .class(
            "pointer-events-none absolute inset-y-0 inset-s-px z-10 flex items-center ps-[calc(--spacing(3)-1px)] opacity-80 has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] [&_svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          )
          .children(startAddon),
      combobox.input(
        InputShell(
          h,
          (options.element ?? h.input).attrs({ "aria-label": label, placeholder }),
          {
          class: [
            startAddon !== undefined &&
              "*:data-[slot=combobox-input]:ps-[calc(--spacing(8.5)-1px)] data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7.5)-1px)] sm:*:data-[slot=combobox-input]:ps-[calc(--spacing(8)-1px)] sm:data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7)-1px)]",
            size === "sm"
              ? "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-6.5"
              : "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-7",
          ],
          name: "combobox-input",
          size,
          },
        ),
      ),
      showTrigger &&
        combobox
          .trigger(
            slot(
              h.button,
              "combobox-trigger",
              inputAction,
              actionEnd,
              "has-[+[data-slot=combobox-clear]]:hidden",
            ),
          )
          .children(combobox.icon(slot(h.span, "combobox-icon")).children(Icon(h, UnfoldMoreIcon))),
      showClear &&
        combobox
          .clear({ element: slot(h.button, "combobox-clear", inputAction, actionEnd) })
          ?.children(Icon(h, Cancel01Icon)),
    );
};

export const ComboboxPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly children: C },
) =>
  combobox
    .positioner(slot(h.div, "combobox-positioner", "z-50 select-none", popupReset))
    .children(
      h.span
        .class(
          "relative flex max-h-full max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) rounded-lg border bg-popover shadow-lg/5 transition-[scale,opacity] not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        )
        .children(
          combobox
            .popup(
              slot(
                h.div,
                "combobox-popup",
                "flex max-h-[min(var(--available-height),23rem)] flex-1 flex-col text-foreground",
              ),
            )
            .children(options.children),
        ),
    );

export const ComboboxList = <M>(h: Html.H<M>, combobox: ComboboxParts) =>
  combobox.list(
    slot(
      h.div,
      "combobox-list",
      "min-h-0 flex-1 overflow-y-auto not-empty:scroll-py-1 not-empty:p-1",
    ),
  );

export const ComboboxItem = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly value: string; readonly children: C },
) =>
  combobox
    .item({
      element: slot(
        h.div,
        "combobox-item",
        "grid grid-cols-[1fr_1rem] gap-2",
        listItem,
        "in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)]",
        listIcons,
      ),
      value: options.value,
    })
    .children(
      h.div.class("col-start-1 row-start-1 min-w-0").children(options.children),
      combobox
        .itemIndicator({ element: h.span.class("col-start-2 row-start-1"), value: options.value })
        ?.children(Icon(h, checkIcon)),
    );

export const ComboboxSeparator = <M>(h: Html.H<M>, combobox: ComboboxParts) =>
  combobox.separator(slot(h.div, "combobox-separator", "mx-2 my-1 h-px bg-border last:hidden"));

export const ComboboxGroup = <M>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly group: string },
) =>
  combobox.group({
    element: slot(h.div, "combobox-group", "[[role=group]+&]:mt-1.5"),
    group: options.group,
  });

export const ComboboxGroupLabel = <M>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly group: string },
) =>
  combobox.groupLabel({
    element: slot(h.div, "combobox-group-label", listGroupLabel),
    group: options.group,
  });

export const ComboboxEmpty = <M>(h: Html.H<M>, combobox: ComboboxParts) =>
  combobox.empty(slot(h.div, "combobox-empty", listEmpty));

export const ComboboxRow = <M>(h: Html.H<M>, combobox: ComboboxParts) =>
  combobox.row(slot(h.div, "combobox-row"));

export const ComboboxStatus = <M>(h: Html.H<M>, combobox: ComboboxParts) =>
  combobox.status(
    slot(
      h.div,
      "combobox-status",
      "px-3 py-2 text-xs font-medium text-muted-foreground empty:m-0 empty:p-0",
    ),
  );

export const ComboboxChips = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly children: C },
) =>
  combobox
    .chips(
      slot(
        h.div,
        "combobox-chips",
        "relative inline-flex min-h-9 w-full flex-wrap gap-1 rounded-lg border border-input bg-background p-[calc(--spacing(1)-1px)] text-base shadow-xs/5 ring-ring/24 transition-shadow outline-none *:min-h-7 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-within:border-ring focus-within:ring-[3px] has-autofill:bg-foreground/4 has-disabled:pointer-events-none has-disabled:opacity-64 has-aria-invalid:border-destructive/36 focus-within:has-aria-invalid:border-destructive/64 focus-within:has-aria-invalid:ring-destructive/16 has-data-[size=lg]:min-h-10 has-data-[size=lg]:*:min-h-8 has-data-[size=sm]:min-h-8 has-data-[size=sm]:*:min-h-6 has-[:disabled,:focus-within,[aria-invalid]]:shadow-none sm:min-h-8 sm:text-sm sm:*:min-h-6 sm:has-data-[size=lg]:min-h-9 sm:has-data-[size=lg]:*:min-h-7 sm:has-data-[size=sm]:min-h-7 sm:has-data-[size=sm]:*:min-h-5 dark:not-has-disabled:bg-input/32 dark:not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24",
      ),
    )
    .children(options.children);

export const ComboboxChipsInput = <M>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly size?: InputShellSize } = {},
) =>
  combobox.input(
    slot(
      h.input,
      "combobox-chips-input",
      "min-w-12 flex-1 bg-transparent text-base outline-none sm:text-sm [[data-slot=combobox-chip]+&]:ps-0.5",
      options.size === "sm" ? "ps-1.5" : "ps-2",
    ).attr("data-size", options.size ?? "default"),
  );

export const ComboboxChip = <M>(
  h: Html.H<M>,
  combobox: ComboboxParts,
  options: { readonly value: string; readonly label: string },
) =>
  combobox
    .chip({
      element: slot(
        h.div,
        "combobox-chip",
        "flex items-center rounded-[calc(var(--radius-md)-1px)] bg-accent ps-2 text-sm font-medium text-accent-foreground outline-none sm:text-xs/(--text-xs--line-height) [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
      ),
      value: options.value,
    })
    .children(
      options.label,
      combobox
        .chipRemove({
          element: slot(
            h.button.attr("aria-label", "Remove"),
            "combobox-chip-remove",
            "h-full shrink-0 cursor-pointer px-1.5 opacity-80 hover:opacity-100 [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
          ),
          value: options.value,
        })
        .children(Icon(h, Cancel01Icon)),
    );
