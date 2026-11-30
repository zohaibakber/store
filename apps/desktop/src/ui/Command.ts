import type { View } from "@effect/ui";
import type { InputElement } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { Search01Icon } from "@hugeicons/core-free-icons";
import type { ClassValue } from "clsx";

import { Icon } from "@/components/Icon";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteList,
  AutocompleteSeparator,
  type AutocompleteParts,
} from "@/ui/Autocomplete";
import type { DialogParts } from "@/ui/Dialog";
import { listItem, modalBackdrop } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { Dialog as CommandDialog, DialogTrigger as CommandDialogTrigger } from "@effect/ui-kit";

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
  options: { readonly children: C; readonly class?: ClassValue },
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
            "fixed inset-0 z-50 flex flex-col items-center px-4 py-[max(--spacing(4),4vh)] sm:py-[10vh]",
          ),
        )
        .children(
          dialog
            .popup(
              slot(
                h.div,
                "command-dialog-popup",
                "relative row-start-2 flex max-h-105 min-h-0 w-full max-w-xl min-w-0 translate-y-[calc(-1.25rem*var(--nested-dialogs))] scale-[calc(1-0.1*var(--nested-dialogs))] flex-col rounded-2xl border bg-popover text-popover-foreground opacity-[calc(1-0.1*var(--nested-dialogs))] shadow-lg/5 transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:bg-muted/72 before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:scale-98 data-ending-style:opacity-0 data-nested:data-ending-style:translate-y-8 data-nested-dialog-open:origin-top data-starting-style:scale-98 data-starting-style:opacity-0 data-nested:data-starting-style:translate-y-8 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
                options.class,
              ),
            )
            .children(options.children),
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
  h.div.class("px-2.5 py-1.5").children(
    AutocompleteInput(h, command, {
      element: options.element,
      class:
        "border-transparent! bg-transparent! shadow-none before:hidden has-focus-visible:ring-0",
      placeholder: options.placeholder,
      size: "lg",
      startAddon: Icon(h, Search01Icon),
    }),
  );

export const CommandList = <M>(h: Html.H<M>, command: CommandParts) =>
  AutocompleteList(h, command).class("not-empty:scroll-py-2 not-empty:p-2");

export const CommandEmpty = <M>(h: Html.H<M>, command: CommandParts) =>
  AutocompleteEmpty(h, command).class("not-empty:py-6");

export const CommandPanel = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "command-panel",
    "relative -mx-px min-h-0 rounded-t-xl border border-b-0 bg-popover bg-clip-padding shadow-xs/5 [clip-path:inset(0_1px)] not-has-[+[data-slot=command-footer]]:-mb-px not-has-[+[data-slot=command-footer]]:rounded-b-2xl not-has-[+[data-slot=command-footer]]:[clip-path:inset(0_1px_1px_1px_round_0_0_calc(var(--radius-2xl)-1px)_calc(var(--radius-2xl)-1px))] before:pointer-events-none before:absolute before:inset-0 before:rounded-t-[calc(var(--radius-xl)-1px)]",
  );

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
    element: slot(h.div, "command-item", "flex select-none", listItem, "py-1.5"),
    value: options.value,
  });

export const CommandSeparator = <M>(h: Html.H<M>, command: CommandParts) =>
  AutocompleteSeparator(h, command).class("my-2").attr("data-slot", "command-separator");

export const CommandShortcut = <M>(h: Html.H<M>) =>
  slot(
    h.kbd,
    "command-shortcut",
    "ms-auto font-sans text-xs font-medium tracking-widest text-muted-foreground/72",
  );

export const CommandFooter = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "command-footer",
    "flex items-center justify-between gap-2 rounded-b-[calc(var(--radius-2xl)-1px)] border-t px-5 py-3 text-xs text-muted-foreground",
  );
