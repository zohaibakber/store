import { Search01Icon } from "@hugeicons/core-free-icons";
import type { ClassValue } from "clsx";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { InputElement } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteList,
  type AutocompleteParts,
} from "@/ui/Autocomplete";
import type { DialogParts } from "@/ui/Dialog";
import { listItem, modalBackdrop, modalSurface, resolveOverlayChildren } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { Dialog as CommandDialog, DialogTrigger as CommandDialogTrigger } from "effect/ui/kit";

export type CommandParts = AutocompleteParts;

type AutocompleteOptions<Msg, RV, RF> = Parameters<typeof Autocomplete<Msg, RV, RF>>[1];

type CommandOptions<Msg, RV, RF> = Omit<AutocompleteOptions<Msg, RV, RF>, "props"> & {
  readonly props: Omit<AutocompleteOptions<Msg, RV, RF>["props"], "open" | "inline">;
};

export const Command = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: CommandOptions<Msg, RV, RF>,
) =>
  Autocomplete<Msg, RV, RF>(h, {
    ...options,
    props: {
      autoHighlight: "always",
      keepHighlight: true,
      ...options.props,
      inline: true,
      open: false,
    },
  });

export const CommandDialogPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  dialog: DialogParts,
  options: { readonly children: C | (() => C); readonly class?: ClassValue },
) =>
  dialog
    .portal(h.div)
    ?.children(
      dialog.backdrop(slot(h.div, "command-dialog-backdrop", modalBackdrop)),
      dialog
        .viewport(
          slot(
            h.div,
            "command-dialog-viewport",
            "fixed inset-0 z-50 flex flex-col items-center px-4 py-[10vh]",
          ),
        )
        .children(
          dialog
            .popup(
              slot(
                h.div,
                "command-dialog-popup",
                `max-h-105 max-w-xl ${modalSurface} data-ending-style:scale-98 data-starting-style:scale-98`,
                options.class,
              ),
            )
            .children(resolveOverlayChildren(options.children)),
        ),
    );

export const CommandInput = <M>(
  h: Html.H<M>,
  command: CommandParts,
  options: {
    readonly placeholder?: string;
    readonly element?: InputElement<M, never>;
  } = {},
) =>
  h.div.class("p-2").children(
    AutocompleteInput(h, command, {
      element: options.element,
      class: "border-transparent bg-transparent outline-none!",
      placeholder: options.placeholder,
      startAddon: Icon(h, Search01Icon),
    }),
  );

export const CommandList = <M>(h: Html.H<M>, command: CommandParts) => AutocompleteList(h, command);

export const CommandEmpty = <M>(h: Html.H<M>, command: CommandParts) =>
  AutocompleteEmpty(h, command).class("not-empty:py-6");

export const CommandPanel = <M>(h: Html.H<M>) =>
  slot(h.div, "command-panel", "flex min-h-0 flex-1 flex-col border-t");

export const CommandGroup = <M>(
  h: Html.H<M>,
  command: CommandParts,
  options: { readonly group: string },
) => AutocompleteGroup(h, command, options).attr("data-slot", "command-group");

export const CommandGroupLabel = <M>(
  h: Html.H<M>,
  command: CommandParts,
  options: { readonly group: string },
) => AutocompleteGroupLabel(h, command, options).attr("data-slot", "command-group-label");

export const CommandItem = <M>(
  h: Html.H<M>,
  command: CommandParts,
  options: { readonly value: string },
) =>
  command.item({
    element: slot(h.div, "command-item", "flex", listItem),
    value: options.value,
  });

export const CommandShortcut = <M>(h: Html.H<M>) =>
  slot(h.kbd, "command-shortcut", "ms-auto font-sans text-xs font-medium text-muted-foreground");

export const CommandFooter = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "command-footer",
    "flex shrink-0 items-center justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground",
  );
