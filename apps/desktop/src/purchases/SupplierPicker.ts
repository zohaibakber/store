import { PlusSignCircleIcon } from "@hugeicons/core-free-icons";
import { Supplier, SupplierId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { replicaTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSeparator,
} from "@/ui/Combobox";
import { Toast, ToastProvider } from "@/ui/Toast";

const CREATE_PREFIX = "create:";

const SupplierPickerMessage = UiSchema.TaggedEnum({
  RequestedOpenCombobox: {},
  RequestedCloseCombobox: {},
  RequestedInputValueCombobox: { text: Schema.String },
  PickedComboboxChoice: { value: Schema.NullOr(Schema.String) },
  SucceededCreateSupplier: { id: SupplierId, name: Schema.String },
  FailedCreateSupplier: { message: Schema.String },
});

export const SupplierPickerEvents = UiSchema.TaggedEnum({
  Picked: { supplierId: SupplierId },
});

export class CreateSupplier extends Command.Service<CreateSupplier>()("purchases/CreateSupplier", {
  args: { name: Schema.String },
  success: SupplierPickerMessage,
  invalidates: () => replicaTags(entityKey("supplier")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ name }) =>
          command((store) => store("SaveSupplier", { name })).pipe(
            Effect.match({
              onFailure: (failure) =>
                SupplierPickerMessage.FailedCreateSupplier({
                  message: failureCopy(failure),
                }),
              onSuccess: ({ result }) =>
                SupplierPickerMessage.SucceededCreateSupplier({
                  id: result.id,
                  name: result.name,
                }),
            }),
          ),
    ),
  );
}

const lowered = (text: string) => text.trim().toLocaleLowerCase();

export const SupplierPickerNoDeps = Html.component({
  name: "SupplierPicker",
  props: Schema.Struct({
    suppliers: Schema.Array(Supplier),
    value: Schema.NullOr(SupplierId),
    label: Schema.String,
    placeholder: Schema.optional(Schema.String),
    canCreate: Schema.Boolean,
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    text: Schema.String,
    creating: Schema.Boolean,
  }),
  message: SupplierPickerMessage,
  events: SupplierPickerEvents,
}).make({
  init: () => ({ open: false, text: "", creating: false }),
  update: ($, message) =>
    SupplierPickerMessage.match(message, {
      RequestedOpenCombobox: () => $.evolve({ open: true }),
      RequestedCloseCombobox: () => $.evolve({ open: false }),
      RequestedInputValueCombobox: ({ text }) => $.evolve({ text }),
      PickedComboboxChoice: ({ value }) => {
        if (value === null) return $.model;
        if (value.startsWith(CREATE_PREFIX)) {
          return $.evolve({ open: false, text: "", creating: true }).run(
            CreateSupplier.make({ name: value.slice(CREATE_PREFIX.length) }),
          );
        }
        const supplier = $.props.suppliers.find((candidate) => candidate.id === value);
        return supplier === undefined
          ? $.model
          : $.evolve({ open: false, text: supplier.name }).emit(
              SupplierPickerEvents.Picked({ supplierId: supplier.id }),
            );
      },
      SucceededCreateSupplier: ({ id, name }) =>
        $.evolve({ creating: false })
          .send(ToastProvider, Toast.success({ id: "supplier-created", title: `${name} added` }))
          .emit(SupplierPickerEvents.Picked({ supplierId: id })),
      FailedCreateSupplier: ({ message }) =>
        $.evolve({ creating: false }).send(
          ToastProvider,
          Toast.error({ id: "supplier-create-failed", title: message }),
        ),
    }),
  view: (h, model) => {
    const { canCreate, label, placeholder = "Choose a supplier…", suppliers, value } = h.props;
    const selected = suppliers.find((supplier) => supplier.id === value);
    const term = model.text.trim();
    const searching = term !== "" && term !== selected?.name;
    const matches = suppliers
      .filter((supplier) => !searching || lowered(supplier.name).includes(lowered(term)))
      .map((supplier) => ({ value: String(supplier.id), label: supplier.name }));
    const offersCreate =
      canCreate &&
      searching &&
      !suppliers.some((supplier) => lowered(supplier.name) === lowered(term));
    const items = offersCreate
      ? [...matches, { value: `${CREATE_PREFIX}${term}`, label: `Add “${term}”` }]
      : matches;
    return Combobox(h, {
      key: "combobox",
      props: {
        autoHighlight: true,
        disabled: model.creating,
        filter: "none",
        inputValue: model.text === "" && selected !== undefined ? selected.name : model.text,
        items,
        open: model.open,
        value: value === null ? null : String(value),
      },
      onEmit: {
        RequestedOpen: () => SupplierPickerMessage.RequestedOpenCombobox(),
        RequestedClose: () => SupplierPickerMessage.RequestedCloseCombobox(),
        RequestedInputValue: ({ inputValue }) =>
          SupplierPickerMessage.RequestedInputValueCombobox({ text: inputValue }),
        Picked: ({ value: picked }) =>
          SupplierPickerMessage.PickedComboboxChoice({
            value: Predicate.isString(picked) ? picked : null,
          }),
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (combobox) =>
        h.div(
          ComboboxInput(h, combobox, { label, placeholder, size: "sm" }),
          ComboboxPopup(h, combobox, {
            children: [
              ComboboxEmpty(h, combobox).children(
                canCreate ? "Type a name to add a supplier." : "No suppliers found.",
              ),
              ComboboxList(h, combobox).children(
                combobox.items.map((item) =>
                  item.value.startsWith(CREATE_PREFIX)
                    ? h.div.key("create").children(
                        matches.length > 0 && ComboboxSeparator(h, combobox),
                        ComboboxItem(h, combobox, {
                          value: item.value,
                          children: [
                            h.span
                              .class("flex min-w-0 items-center gap-2")
                              .children(
                                Icon(h, PlusSignCircleIcon, { class: "size-4 shrink-0" }).attr(
                                  "aria-hidden",
                                  "true",
                                ),
                                h.span.class("truncate").children(item.label),
                              ),
                          ],
                        }),
                      )
                    : ComboboxItem(h, combobox, {
                        value: item.value,
                        children: [
                          h.span
                            .attr("title", item.label)
                            .class("block truncate")
                            .children(item.label),
                        ],
                      }),
                ),
              ),
            ],
          }),
        ),
    });
  },
});

export const SupplierPicker = SupplierPickerNoDeps.pipe(Component.provide(CreateSupplier.layer));
