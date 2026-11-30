import { UiSchema } from "@effect/ui";
import { TooltipProvider } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@/ui/Autocomplete";
import { Button } from "@/ui/Button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/ui/Combobox";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandShortcut,
} from "@/ui/Command";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogDescription,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/ui/Dialog";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubTrigger,
} from "@/ui/Menu";
import { Popover, PopoverDescription, PopoverPopup, PopoverTitle } from "@/ui/Popover";
import { Select, SelectItem, SelectLabel, SelectPopup, SelectTrigger } from "@/ui/Select";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/ui/Sheet";
import { Toast, ToastProvider, Toasts } from "@/ui/Toast";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

const SheetSide = Schema.Literals(["right", "left", "top", "bottom"]);

const OverlayMessage = UiSchema.TaggedEnum({
  RequestedOpenDialog: {},
  RequestedCloseDialog: {},
  RequestedOpenAlertDialog: {},
  RequestedCloseAlertDialog: {},
  ClickedDiscardDraft: {},
  ClickedOpenSheet: { side: SheetSide },
  RequestedCloseSheet: {},
  RequestedOpenPopover: {},
  RequestedClosePopover: {},
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
  RequestedOpenShareMenu: {},
  RequestedCloseShareMenu: {},
  PickedMenuItem: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
  RequestedOpenSelect: {},
  RequestedCloseSelect: {},
  PickedSelectChoice: { value: Schema.String },
  RequestedOpenCombobox: {},
  RequestedCloseCombobox: {},
  PickedComboboxChoice: { value: Schema.NullOr(Schema.String) },
  RequestedInputValueCombobox: { text: Schema.String },
  RequestedOpenAutocomplete: {},
  RequestedCloseAutocomplete: {},
  UpdatedAutocomplete: { value: Schema.String },
  RequestedOpenCommandDialog: {},
  RequestedCloseCommandDialog: {},
  UpdatedCommandQuery: { query: Schema.String },
  ClickedToast: { kind: Schema.Literals(["success", "error", "info", "warning", "loading"]) },
  ClickedToastUndo: {},
});

const OverlayModel = Schema.Struct({
  dialog: Schema.Boolean,
  alertDialog: Schema.Boolean,
  sheet: Schema.Boolean,
  sheetSide: SheetSide,
  popover: Schema.Boolean,
  menu: Schema.Boolean,
  shareMenu: Schema.Boolean,
  wrapLines: Schema.Boolean,
  density: Schema.String,
  picked: Schema.String,
  select: Schema.Boolean,
  theme: Schema.String,
  combobox: Schema.Boolean,
  fruit: Schema.NullOr(Schema.String),
  fruitText: Schema.String,
  autocomplete: Schema.Boolean,
  search: Schema.String,
  command: Schema.Boolean,
  commandQuery: Schema.String,
  toasts: Schema.Number,
});

const themes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const fruits = [
  { value: "apple", label: "Apple" },
  { value: "apricot", label: "Apricot" },
  { value: "banana", label: "Banana" },
  { value: "grape", label: "Grape" },
  { value: "mango", label: "Mango" },
  { value: "orange", label: "Orange" },
];

const menuItems = [
  { value: "copy", label: "Copy" },
  { value: "paste", label: "Paste" },
  { value: "wrap", label: "Wrap lines" },
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
  { value: "share", label: "Share" },
  { value: "delete", label: "Delete" },
];

const shareItems = [
  { value: "email", label: "Email" },
  { value: "link", label: "Copy link" },
];

const commandItems = [
  { value: "new-sale", label: "New sale", group: "Actions" },
  { value: "add-product", label: "Add product", group: "Actions" },
  { value: "settings", label: "Settings", group: "Actions" },
  { value: "paracetamol", label: "Paracetamol 500 mg", group: "Products" },
  { value: "amoxicillin", label: "Amoxicillin 250 mg", group: "Products" },
];

const noop = () => undefined;

const Demo = <M>(h: Html.H<M>, title: string) =>
  h.div
    .class("flex flex-col gap-2")
    .forward((row) =>
      h.section
        .class("flex flex-col gap-2")
        .children(h.h3.class("text-sm font-medium text-muted-foreground").children(title), row),
    );

const OverlayGalleryBody = Html.component({
  name: "OverlayGalleryBody",
  model: OverlayModel,
  message: OverlayMessage,
}).make({
  init: () => ({
    dialog: false,
    alertDialog: false,
    sheet: false,
    sheetSide: "right" as const,
    popover: false,
    menu: false,
    shareMenu: false,
    wrapLines: true,
    density: "comfortable",
    picked: "nothing yet",
    select: false,
    theme: "system",
    combobox: false,
    fruit: "banana",
    fruitText: "Banana",
    autocomplete: false,
    search: "",
    command: false,
    commandQuery: "",
    toasts: 0,
  }),
  update: {
    RequestedOpenDialog: ($) => $.evolve({ dialog: true }),
    RequestedCloseDialog: ($) => $.evolve({ dialog: false }),
    RequestedOpenAlertDialog: ($) => $.evolve({ alertDialog: true }),
    RequestedCloseAlertDialog: ($) => $.evolve({ alertDialog: false }),
    ClickedDiscardDraft: ($) =>
      $.evolve({ alertDialog: false }).send(
        ToastProvider,
        Toast.success({ id: "draft-discarded", title: "Draft discarded" }),
      ),
    ClickedOpenSheet: ($, { side }) => $.evolve({ sheet: true, sheetSide: side }),
    RequestedCloseSheet: ($) => $.evolve({ sheet: false }),
    RequestedOpenPopover: ($) => $.evolve({ popover: true }),
    RequestedClosePopover: ($) => $.evolve({ popover: false }),
    RequestedOpenMenu: ($) => $.evolve({ menu: true }),
    RequestedCloseMenu: ($) => $.evolve({ menu: false, shareMenu: false }),
    RequestedOpenShareMenu: ($) => $.evolve({ shareMenu: true }),
    RequestedCloseShareMenu: ($) => $.evolve({ shareMenu: false }),
    PickedMenuItem: ($, { checked, value }) =>
      value === "wrap"
        ? $.evolve({ wrapLines: checked === true, picked: value })
        : $.evolve({
            density: value === "compact" || value === "comfortable" ? value : $.model.density,
            menu: false,
            picked: value,
            shareMenu: false,
          }),
    RequestedOpenSelect: ($) => $.evolve({ select: true }),
    RequestedCloseSelect: ($) => $.evolve({ select: false }),
    PickedSelectChoice: ($, { value }) => $.evolve({ select: false, theme: value }),
    RequestedOpenCombobox: ($) => $.evolve({ combobox: true }),
    RequestedCloseCombobox: ($) => $.evolve({ combobox: false }),
    PickedComboboxChoice: ($, { value }) => $.evolve({ fruit: value }),
    RequestedInputValueCombobox: ($, { text }) => $.evolve({ fruitText: text }),
    RequestedOpenAutocomplete: ($) => $.evolve({ autocomplete: true }),
    RequestedCloseAutocomplete: ($) => $.evolve({ autocomplete: false }),
    UpdatedAutocomplete: ($, { value }) => $.evolve({ search: value }),
    RequestedOpenCommandDialog: ($) => $.evolve({ command: true }),
    RequestedCloseCommandDialog: ($) => $.evolve({ command: false, commandQuery: "" }),
    UpdatedCommandQuery: ($, { query }) => $.evolve({ commandQuery: query }),
    ClickedToast: ($, { kind }) =>
      $.evolve({ toasts: (count) => count + 1 }).send(
        ToastProvider,
        Toast[kind]({
          id: `gallery-${$.model.toasts}`,
          title: kind === "error" ? "Couldn't save" : `Toast ${kind}`,
          description: kind === "loading" ? undefined : "Sent from an update, in one line.",
        }),
      ),
    ClickedToastUndo: ($) => $.send(ToastProvider, Toast.info({ id: "undone", title: "Undone" })),
  },
  view: (h, model) =>
    h.div.class("flex flex-col gap-8").children(
      Demo(h, "Dialog and alert dialog")
        .class("flex-row flex-wrap items-center")
        .children(
          Dialog(h, {
            key: "dialog",
            props: { open: model.dialog },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenDialog(),
              RequestedClose: () => OverlayMessage.RequestedCloseDialog(),
              Settled: noop,
            },
            view: (dialog) =>
              h.div(
                dialog.trigger(Button(h, { variant: "outline" })).children("Open dialog"),
                DialogPopup(h, dialog, {
                  children: [
                    DialogHeader(h).children(
                      DialogTitle(h, dialog).children("Edit product"),
                      DialogDescription(h, dialog).children("Changes apply to every branch."),
                    ),
                    DialogPanel(h).children(
                      h.p
                        .class("text-sm")
                        .children("The panel scrolls when its content is taller than the dialog."),
                    ),
                    DialogFooter(h).children(
                      Button(h, { element: dialog.close(h.button), variant: "ghost" }).children(
                        "Cancel",
                      ),
                      Button(h, { element: dialog.close(h.button) }).children("Save"),
                    ),
                  ],
                }),
              ),
          }),
          AlertDialog(h, {
            key: "alert-dialog",
            props: { open: model.alertDialog },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenAlertDialog(),
              RequestedClose: () => OverlayMessage.RequestedCloseAlertDialog(),
              Settled: noop,
            },
            view: (alertDialog) =>
              h.div(
                alertDialog
                  .trigger(Button(h, { variant: "destructive-outline" }))
                  .children("Discard draft"),
                AlertDialogPopup(h, alertDialog, {
                  children: [
                    AlertDialogHeader(h).children(
                      AlertDialogTitle(h, alertDialog).children("Discard this draft?"),
                      AlertDialogDescription(h, alertDialog).children("You can't undo this."),
                    ),
                    AlertDialogFooter(h).children(
                      alertDialog
                        .initialFocus(
                          Button(h, { element: alertDialog.close(h.button), variant: "ghost" }),
                        )
                        .children("Cancel"),
                      Button(h, { variant: "destructive" })
                        .on("click", OverlayMessage.ClickedDiscardDraft())
                        .children("Discard"),
                    ),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, "Sheet")
        .class("flex-row flex-wrap items-center")
        .children(
          (["right", "left", "top", "bottom"] as const).map((side) =>
            Button(h, { variant: "outline" })
              .key(side)
              .on("click", OverlayMessage.ClickedOpenSheet({ side }))
              .children(`Sheet ${side}`),
          ),
          Sheet(h, {
            key: "sheet",
            props: { open: model.sheet },
            onEmit: {
              RequestedOpen: noop,
              RequestedClose: () => OverlayMessage.RequestedCloseSheet(),
              Settled: noop,
            },
            view: (sheet) =>
              h.div(
                SheetPopup(h, sheet, {
                  side: model.sheetSide,
                  children: [
                    SheetHeader(h).children(
                      SheetTitle(h, sheet).children("Filters"),
                      SheetDescription(h, sheet).children("Narrow the product list."),
                    ),
                    SheetPanel(h).children(
                      h.p.class("text-sm").children("Anchored to the ", model.sheetSide, "."),
                    ),
                    SheetFooter(h).children(
                      Button(h, { element: sheet.close(h.button) }).children("Done"),
                    ),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, "Popover and tooltip")
        .class("flex-row flex-wrap items-center")
        .children(
          Popover(h, {
            key: "popover",
            props: { open: model.popover },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenPopover(),
              RequestedClose: () => OverlayMessage.RequestedClosePopover(),
              Settled: noop,
            },
            view: (popover) =>
              h.div(
                popover
                  .trigger({ element: Button(h, { variant: "outline" }) })
                  .children("Open popover"),
                PopoverPopup(h, popover, {
                  children: [
                    PopoverTitle(h, popover).children("Low stock"),
                    PopoverDescription(h, popover).children(
                      "Three products are below their reorder level.",
                    ),
                  ],
                }),
              ),
          }),
          Tooltip(h, {
            key: "tooltip",
            props: {},
            view: (tooltip) =>
              h.div(
                tooltip
                  .trigger(Button(h, { variant: "outline" }).attr("aria-label", "Save"))
                  .children("Hover me"),
                TooltipPopup(h, tooltip, { children: ["Saves the draft"] }),
              ),
          }),
        ),
      Demo(h, `Menu, last picked: ${model.picked}`)
        .class("flex-row flex-wrap items-center")
        .children(
          Menu(h, {
            key: "menu",
            props: {
              open: model.menu,
              items: menuItems.map((item) => ({
                ...item,
                checked:
                  item.value === "wrap"
                    ? model.wrapLines
                    : item.value === "compact" || item.value === "comfortable"
                      ? item.value === model.density
                      : undefined,
              })),
            },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenMenu(),
              RequestedClose: () => OverlayMessage.RequestedCloseMenu(),
              Picked: ({ checked, value }) => OverlayMessage.PickedMenuItem({ checked, value }),
              Highlighted: noop,
              RequestedQuery: noop,
              Settled: noop,
            },
            view: (menu) =>
              h.div(
                menu.trigger({ element: Button(h, { variant: "outline" }) }).children("Edit menu"),
                MenuPopup(h, menu, {
                  children: [
                    MenuItem(h, menu, { value: "copy" }).children(
                      "Copy",
                      MenuShortcut(h).children("Ctrl+C"),
                    ),
                    MenuItem(h, menu, { value: "paste" }).children("Paste"),
                    MenuSeparator(h, menu),
                    MenuCheckboxItem(h, menu, {
                      children: ["Wrap lines"],
                      value: "wrap",
                    }),
                    MenuSeparator(h, menu),
                    MenuRadioGroup(h, menu).children(
                      MenuRadioItem(h, menu, { children: ["Compact"], value: "compact" }),
                      MenuRadioItem(h, menu, { children: ["Comfortable"], value: "comfortable" }),
                    ),
                    MenuSeparator(h, menu),
                    MenuSub(h, {
                      key: "share",
                      props: { open: model.shareMenu, items: shareItems, parentItem: "share" },
                      onEmit: {
                        RequestedOpen: () => OverlayMessage.RequestedOpenShareMenu(),
                        RequestedClose: () => OverlayMessage.RequestedCloseShareMenu(),
                        Picked: ({ checked, value }) =>
                          OverlayMessage.PickedMenuItem({ checked, value }),
                        Highlighted: noop,
                        RequestedQuery: noop,
                        Settled: noop,
                      },
                      view: (shareMenu) =>
                        h.div(
                          MenuSubTrigger(h, menu, shareMenu, {
                            children: ["Share"],
                            value: "share",
                          }),
                          MenuPopup(h, shareMenu, {
                            children: [
                              MenuItem(h, shareMenu, { value: "email" }).children("Email"),
                              MenuItem(h, shareMenu, { value: "link" }).children("Copy link"),
                            ],
                          }),
                        ),
                    }),
                    MenuItem(h, menu, { value: "delete", variant: "destructive" }).children(
                      "Delete",
                    ),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, `Select, value: ${model.theme}`)
        .class("max-w-64")
        .children(
          Select(h, {
            key: "select",
            props: { open: model.select, value: model.theme, items: themes },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenSelect(),
              RequestedClose: () => OverlayMessage.RequestedCloseSelect(),
              Picked: ({ value }) => OverlayMessage.PickedSelectChoice({ value: String(value) }),
              Settled: noop,
            },
            view: (select) =>
              h.div.class("flex flex-col").children(
                SelectLabel(h, select).children("Theme"),
                SelectTrigger(h, select),
                SelectPopup(h, select, {
                  children: themes.map(({ label, value }) =>
                    SelectItem(h, select, { children: [label], value }),
                  ),
                }),
              ),
          }),
        ),
      Demo(h, "Combobox")
        .class("max-w-64")
        .children(
          Combobox(h, {
            key: "combobox",
            props: {
              open: model.combobox,
              value: model.fruit,
              inputValue: model.fruitText,
              items: fruits,
            },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenCombobox(),
              RequestedClose: () => OverlayMessage.RequestedCloseCombobox(),
              Picked: ({ value }) =>
                OverlayMessage.PickedComboboxChoice({
                  value: Predicate.isString(value) ? value : null,
                }),
              RequestedInputValue: ({ inputValue }) =>
                OverlayMessage.RequestedInputValueCombobox({ text: inputValue }),
              Highlighted: noop,
              Settled: noop,
            },
            view: (combobox) =>
              h.div(
                ComboboxInput(h, combobox, { showClear: true }),
                ComboboxPopup(h, combobox, {
                  children: [
                    ComboboxEmpty(h, combobox).children("No fruit found"),
                    ComboboxList(h, combobox).children(
                      combobox.items.map(({ label, value }) =>
                        ComboboxItem(h, combobox, { children: [label], value }),
                      ),
                    ),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, "Autocomplete")
        .class("max-w-64")
        .children(
          Autocomplete(h, {
            key: "autocomplete",
            props: { open: model.autocomplete, value: model.search, items: fruits },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenAutocomplete(),
              RequestedClose: () => OverlayMessage.RequestedCloseAutocomplete(),
              Updated: ({ value }) => OverlayMessage.UpdatedAutocomplete({ value }),
              Highlighted: noop,
              Settled: noop,
            },
            view: (autocomplete) =>
              h.div(
                AutocompleteInput(h, autocomplete, {
                  placeholder: "Search fruit",
                  showClear: true,
                }),
                AutocompletePopup(h, autocomplete, {
                  children: [
                    AutocompleteEmpty(h, autocomplete).children("No fruit found"),
                    AutocompleteList(h, autocomplete).children(
                      autocomplete.items.map(({ label, value }) =>
                        AutocompleteItem(h, autocomplete, { value }).children(label),
                      ),
                    ),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, "Command")
        .class("flex-row flex-wrap items-center")
        .children(
          CommandDialog(h, {
            key: "command",
            props: { open: model.command },
            onEmit: {
              RequestedOpen: () => OverlayMessage.RequestedOpenCommandDialog(),
              RequestedClose: () => OverlayMessage.RequestedCloseCommandDialog(),
              Settled: noop,
            },
            view: (dialog) =>
              h.div(
                dialog.trigger(Button(h, { variant: "outline" })).children("Open command menu"),
                CommandDialogPopup(h, dialog, {
                  children: [
                    Command(h, {
                      props: { items: commandItems, value: model.commandQuery },
                      onEmit: {
                        RequestedOpen: noop,
                        RequestedClose: noop,
                        Updated: ({ value }) =>
                          OverlayMessage.UpdatedCommandQuery({ query: value }),
                        Highlighted: noop,
                        Settled: noop,
                      },
                      view: (command) =>
                        h.div.class("contents").children(
                          CommandInput(h, command, { placeholder: "Search…" }),
                          h.div.class("flex min-h-0 flex-col px-1").children(
                            CommandPanel(h).children(
                              CommandEmpty(h, command).children("Nothing found"),
                              CommandList(h, command).children(
                                command.groups.map((group) =>
                                  CommandGroup(h, command, { group: group.key ?? "" }).children(
                                    CommandGroupLabel(h, command, {
                                      group: group.key ?? "",
                                    }).children(group.key),
                                    group.items.map((item) =>
                                      CommandItem(h, command, { value: item.value }).children(
                                        item.label,
                                        CommandShortcut(h).children("↵"),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          CommandFooter(h).children("↑↓ to move, Enter to run"),
                        ),
                    }),
                  ],
                }),
              ),
          }),
        ),
      Demo(h, "Toast")
        .class("flex-row flex-wrap items-center")
        .children(
          (["success", "error", "info", "warning", "loading"] as const).map((kind) =>
            Button(h, { variant: "outline" })
              .key(kind)
              .on("click", OverlayMessage.ClickedToast({ kind }))
              .children(kind),
          ),
        ),
    ),
});

export const OverlayGallery = Html.component({
  name: "OverlayGallery",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.section.attr("data-gallery", "overlay").children(
      h.h2.class("mb-4 text-lg font-medium").children("Overlay"),
      TooltipProvider(h, {
        props: {},
        view: () => Toasts(h, { children: [OverlayGalleryBody(h, {})] }),
      }),
    ),
});
