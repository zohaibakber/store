import { Supplier, SupplierId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema, Validation } from "effect/ui";
import { Html } from "effect/ui/html";

import { FormField } from "@/components/FormField";
import { invalidationTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/ui/Sheet";
import { Textarea } from "@/ui/Textarea";
import { Toast, ToastProvider } from "@/ui/Toast";

const MAX_NAME = 200;
const MAX_PHONE = 20;
const MAX_NOTE = 500;
const FORM_ID = "supplier-form";

const SupplierFormValidation = Validation.make(
  {
    name: { required: "Name is required", rules: [Validation.Rule.maxLength(MAX_NAME)] },
    phone: {},
    note: { rules: [Validation.Rule.maxLength(MAX_NOTE)] },
  },
  { mode: "onChange" },
);

const FieldName = Schema.Literals(["name", "phone", "note"]);

const SupplierSheetMessage = UiSchema.TaggedEnum({
  UpdatedField: { name: FieldName, value: Schema.String },
  SubmittedForm: {},
  RequestedCloseSheet: {},
  SucceededSaveSupplier: { name: Schema.String },
  FailedSaveSupplier: { message: Schema.String },
});

export const SupplierSheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Saved: {},
});

const digitsOf = (value: string) => value.replace(/\D/gu, "").slice(0, MAX_PHONE);

const normalized = (name: string) => name.trim().toLocaleLowerCase();

const isDuplicate = (taken: ReadonlyArray<string>, current: string | undefined, name: string) =>
  normalized(name) !== normalized(current ?? "") &&
  taken.some((other) => normalized(other) === normalized(name));

export class SaveSupplier extends Command.Service<SaveSupplier>()("suppliers/SaveSupplier", {
  args: {
    id: Schema.optional(SupplierId),
    name: Schema.String,
    phone: Schema.String,
    note: Schema.String,
  },
  success: SupplierSheetMessage,
  invalidates: () => invalidationTags(entityKey("supplier")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ id, ...fields }) =>
          command((store) =>
            store("SaveSupplier", id === undefined ? fields : { id, ...fields }),
          ).pipe(
            Effect.match({
              onFailure: (failure) =>
                SupplierSheetMessage.FailedSaveSupplier({
                  message: failureCopy(failure),
                }),
              onSuccess: ({ result }) =>
                SupplierSheetMessage.SucceededSaveSupplier({ name: result.name }),
            }),
          ),
    ),
  );
}

export const SupplierSheetNoDeps = Html.component({
  name: "SupplierSheet",
  props: Schema.Struct({
    initialSupplier: Schema.NullOr(Supplier),
    taken: Schema.Array(Schema.String),
  }),
  model: Schema.Struct({ form: SupplierFormValidation.State, saving: Schema.Boolean }),
  message: SupplierSheetMessage,
  events: SupplierSheetEvents,
}).make({
  init: ($) => ({
    form: SupplierFormValidation.init({
      name: $.props.initialSupplier?.name ?? "",
      phone: $.props.initialSupplier?.phone ?? "",
      note: $.props.initialSupplier?.note ?? "",
    }),
    saving: false,
  }),
  update: ($, message) => {
    return SupplierSheetMessage.match(message, {
      UpdatedField: ({ name, value }) =>
        $.model.saving
          ? $.model
          : $.evolve({
              form: (form) =>
                SupplierFormValidation.change(
                  form,
                  name,
                  name === "phone" ? digitsOf(value) : value,
                ),
            }),
      SubmittedForm: () => {
        const form = SupplierFormValidation.submit($.model.form);
        const values = SupplierFormValidation.validate(form).value;
        if (
          $.model.saving ||
          Option.isNone(values) ||
          isDuplicate($.props.taken, $.props.initialSupplier?.name, values.value.name)
        ) {
          return $.evolve({ form });
        }
        const { name, note, phone } = values.value;
        const id = $.props.initialSupplier?.id;
        return $.evolve({ form, saving: true }).run(
          SaveSupplier.make(
            id === undefined
              ? { name: name.trim(), note, phone }
              : { id, name: name.trim(), note, phone },
          ),
        );
      },
      RequestedCloseSheet: () => $.emit(SupplierSheetEvents.RequestedClose()),
      SucceededSaveSupplier: ({ name }) =>
        $.evolve({ saving: false })
          .send(
            ToastProvider,
            Toast.success({
              id: "supplier-saved",
              title: $.props.initialSupplier === null ? `${name} added` : `${name} updated`,
            }),
          )
          .emit(SupplierSheetEvents.Saved()),
      FailedSaveSupplier: ({ message }) =>
        $.evolve({ saving: false }).send(
          ToastProvider,
          Toast.error({ id: "supplier-save-failed", title: message }),
        ),
    });
  },
  view: (h, model) => {
    const { initialSupplier, taken } = h.props;
    const { fields } = SupplierFormValidation.validate(model.form, {
      name: AsyncResult.success(
        isDuplicate(taken, initialSupplier?.name, model.form.values.name)
          ? ["A supplier with this name already exists."]
          : [],
      ),
    });
    const nameError = fields.name._tag === "Invalid" ? fields.name.errors[0] : undefined;
    const editing = initialSupplier !== null;
    return Sheet(h, {
      key: "sheet",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => SupplierSheetMessage.RequestedCloseSheet(),
        Settled: () => undefined,
      },
      view: (sheet) =>
        h.div(
          SheetPopup(h, sheet, {
            showCloseButton: false,
            variant: "inset",
            children: [
              SheetHeader(h).children(
                SheetTitle(h, sheet).children(editing ? "Edit supplier" : "Add supplier"),
                SheetDescription(h, sheet).children(
                  "The name appears on purchase orders. The number is used for WhatsApp.",
                ),
              ),
              SheetPanel(h).children(
                h.form
                  .attr("id", FORM_ID)
                  .attr("novalidate", "")
                  .class("flex flex-col gap-4")
                  .on("submit", SupplierSheetMessage.SubmittedForm())
                  .children(
                    FormField(h, {
                      id: "supplier-name",
                      label: "Name",
                      error: nameError,
                      control: ({ control }) => [
                        Input(h, {
                          element: control(
                            h.input.attrs({
                              maxlength: String(MAX_NAME),
                            }),
                          ),
                          props: { disabled: model.saving, value: model.form.values.name },
                          onUpdate: ({ value }) =>
                            SupplierSheetMessage.UpdatedField({ name: "name", value }),
                        }),
                      ],
                    }),
                    FormField(h, {
                      id: "supplier-phone",
                      label: "WhatsApp number",
                      description:
                        "Digits only, starting with the country code. Used to send orders on WhatsApp.",
                      control: ({ control }) => [
                        Input(h, {
                          element: control(
                            h.input.attrs({
                              inputmode: "numeric",
                              placeholder: "923001234567",
                            }),
                          ),
                          props: { disabled: model.saving, value: model.form.values.phone },
                          onUpdate: ({ value }) =>
                            SupplierSheetMessage.UpdatedField({ name: "phone", value }),
                        }),
                      ],
                    }),
                    FormField(h, {
                      id: "supplier-note",
                      label: "Note",
                      control: ({ control }) => [
                        Textarea(h, {
                          element: control(
                            h.textarea
                              .attrs({
                                maxlength: String(MAX_NOTE),
                                placeholder: "Delivery days, payment terms, contact person",
                                rows: "3",
                              })
                              .value(model.form.values.note)
                              .disabled(model.saving)
                              .on("input", ({ value }) =>
                                SupplierSheetMessage.UpdatedField({ name: "note", value }),
                              ),
                          ),
                        }),
                      ],
                    }),
                  ),
              ),
              SheetFooter(h).children(
                Button(h, { variant: "ghost" })
                  .on("click", SupplierSheetMessage.RequestedCloseSheet())
                  .children("Cancel"),
                Button(h, {
                  loading: model.saving,
                })
                  .attrs({ form: FORM_ID, type: "submit" })
                  .disabled(model.saving || fields.name._tag === "Invalid")
                  .children(editing ? "Save" : "Add supplier"),
              ),
            ],
          }),
        ),
    });
  },
});

export const SupplierSheet = SupplierSheetNoDeps.pipe(Component.provide(SaveSupplier.layer));
