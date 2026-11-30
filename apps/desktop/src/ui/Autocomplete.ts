import type { View } from "@effect/ui";
import { Autocomplete as KitAutocomplete, type InputElement } from "@effect/ui-kit";
import type * as Component from "@effect/ui/Component";
import type { Html } from "@effect/ui/html";
import { Cancel01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import type { ClassValue } from "clsx";

import { Icon } from "@/components/Icon";
import { InputShell, type InputShellSize } from "@/ui/InputShell";
import { inputAction, listEmpty, listGroupLabel, listItem, popupReset } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export type AutocompleteParts = Component.Headless.Parts<typeof KitAutocomplete>;

type AutocompleteOptions<Msg, RV, RF> = Parameters<typeof KitAutocomplete<Msg, RV, RF>>[1];

export const Autocomplete = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: AutocompleteOptions<Msg, RV, RF>,
) =>
  KitAutocomplete<Msg, RV, RF>(h, {
    ...options,
    props: { align: "start", side: "bottom", sideOffset: 4, ...options.props },
  });

export const AutocompleteInput = <M>(
  h: Html.H<M>,
  autocomplete: AutocompleteParts,
  options: {
    readonly size?: InputShellSize;
    readonly showTrigger?: boolean;
    readonly showClear?: boolean;
    readonly startAddon?: View.Input<M>;
    readonly placeholder?: string;
    readonly element?: InputElement<M, never>;
    readonly class?: ClassValue;
  } = {},
) => {
  const { showClear = false, showTrigger = false, size = "default", startAddon } = options;
  const actionEnd = size === "sm" ? "inset-e-0" : "inset-e-0.5";
  return autocomplete
    .inputGroup(
      slot(
        h.div,
        "autocomplete-input-group",
        "relative w-full text-foreground not-has-[>*.w-full]:w-fit has-disabled:opacity-64",
      ),
    )
    .children(
      startAddon !== undefined &&
        h.div
          .attr("aria-hidden", "true")
          .attr("data-slot", "autocomplete-start-addon")
          .class(
            "pointer-events-none absolute inset-y-0 inset-s-px z-10 flex items-center ps-[calc(--spacing(3)-1px)] opacity-80 has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] [&_svg]:-mx-0.5 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          )
          .children(startAddon),
      autocomplete.input(
        InputShell(h, (options.element ?? h.input).attr("placeholder", options.placeholder), {
          class: [
            startAddon !== undefined &&
              "*:data-[slot=autocomplete-input]:ps-[calc(--spacing(8.5)-1px)] data-[size=sm]:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(7.5)-1px)] sm:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(8)-1px)] sm:data-[size=sm]:*:data-[slot=autocomplete-input]:ps-[calc(--spacing(7)-1px)]",
            size === "sm"
              ? "has-[+[data-slot=autocomplete-trigger],+[data-slot=autocomplete-clear]]:*:data-[slot=autocomplete-input]:pe-6.5"
              : "has-[+[data-slot=autocomplete-trigger],+[data-slot=autocomplete-clear]]:*:data-[slot=autocomplete-input]:pe-7",
            options.class,
          ],
          name: "autocomplete-input",
          size,
        }),
      ),
      showTrigger &&
        autocomplete
          .trigger(
            slot(
              h.button,
              "autocomplete-trigger",
              inputAction,
              actionEnd,
              "has-[+[data-slot=autocomplete-clear]]:hidden",
            ),
          )
          .children(
            autocomplete.icon(slot(h.span, "autocomplete-icon")).children(Icon(h, UnfoldMoreIcon)),
          ),
      showClear &&
        autocomplete
          .clear({ element: slot(h.button, "autocomplete-clear", inputAction, actionEnd) })
          ?.children(Icon(h, Cancel01Icon)),
    );
};

export const AutocompletePopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  autocomplete: AutocompleteParts,
  options: { readonly children: C },
) =>
  autocomplete
    .positioner(slot(h.div, "autocomplete-positioner", "z-50 select-none", popupReset))
    .children(
      h.span
        .class(
          "relative flex max-h-full max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) rounded-lg border bg-popover shadow-lg/5 transition-[scale,opacity] not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        )
        .children(
          autocomplete
            .popup(
              slot(
                h.div,
                "autocomplete-popup",
                "flex max-h-[min(var(--available-height),23rem)] flex-1 flex-col text-foreground",
              ),
            )
            .children(options.children),
        ),
    );

export const AutocompleteList = <M>(h: Html.H<M>, autocomplete: AutocompleteParts) =>
  autocomplete.list(
    slot(
      h.div,
      "autocomplete-list",
      "min-h-0 flex-1 overflow-y-auto not-empty:scroll-py-1 not-empty:p-1",
    ),
  );

export const AutocompleteItem = <M>(
  h: Html.H<M>,
  autocomplete: AutocompleteParts,
  options: { readonly value: string },
) =>
  autocomplete.item({
    element: slot(h.div, "autocomplete-item", "flex select-none", listItem),
    value: options.value,
  });

export const AutocompleteSeparator = <M>(h: Html.H<M>, autocomplete: AutocompleteParts) =>
  autocomplete.separator(
    slot(h.div, "autocomplete-separator", "mx-2 my-1 h-px bg-border last:hidden"),
  );

export const AutocompleteGroup = <M>(
  h: Html.H<M>,
  autocomplete: AutocompleteParts,
  options: { readonly group: string },
) =>
  autocomplete.group({
    element: slot(h.div, "autocomplete-group", "[[role=group]+&]:mt-1.5"),
    group: options.group,
  });

export const AutocompleteGroupLabel = <M>(
  h: Html.H<M>,
  autocomplete: AutocompleteParts,
  options: { readonly group: string },
) =>
  autocomplete.groupLabel({
    element: slot(h.div, "autocomplete-group-label", listGroupLabel),
    group: options.group,
  });

export const AutocompleteEmpty = <M>(h: Html.H<M>, autocomplete: AutocompleteParts) =>
  autocomplete.empty(slot(h.div, "autocomplete-empty", listEmpty));

export const AutocompleteRow = <M>(h: Html.H<M>, autocomplete: AutocompleteParts) =>
  autocomplete.row(slot(h.div, "autocomplete-row"));

export const AutocompleteStatus = <M>(h: Html.H<M>, autocomplete: AutocompleteParts) =>
  autocomplete.status(
    slot(
      h.div,
      "autocomplete-status",
      "px-3 py-2 text-xs font-medium text-muted-foreground empty:m-0 empty:p-0",
    ),
  );
