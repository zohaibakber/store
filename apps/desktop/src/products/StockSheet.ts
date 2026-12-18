import { Batch, BatchId, ProductId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema, Validation } from "effect/ui";
import { Html } from "effect/ui/html";

import { ExpiryPicker } from "@/components/ExpiryPicker";
import { FormField } from "@/components/FormField";
import { replicaTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { NumberField } from "@/ui/NumberField";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/ui/Sheet";
import { Toast, ToastProvider } from "@/ui/Toast";

const MAX_BATCH_NUMBER = 64;
const NON_NEGATIVE_WHOLE = "Enter a non-negative whole number.";

const isWhole = (value: number | null) => value === null || (Number.isInteger(value) && value >= 0);

const StockValidation = Validation.make({
  batchNumber: {
    rules: [
      Validation.Rule.maxLength(
        MAX_BATCH_NUMBER,
        `Batch number can be at most ${MAX_BATCH_NUMBER} characters.`,
      ),
    ],
  },
  expiresAt: { value: Schema.NullOr(Schema.DateTimeUtc) },
  packQuantity: { value: Schema.NullOr(Schema.Number), rules: [[isWhole, NON_NEGATIVE_WHOLE]] },
  unitQuantity: { value: Schema.NullOr(Schema.Number), rules: [[isWhole, NON_NEGATIVE_WHOLE]] },
});

const QuantityName = Schema.Literals(["packQuantity", "unitQuantity"]);

const StockSheetMessage = UiSchema.TaggedEnum({
  UpdatedBatchNumber: { value: Schema.String },
  UpdatedQuantity: { name: QuantityName, value: Schema.NullOr(Schema.Number) },
  ChangedExpiry: { date: Schema.NullOr(Schema.DateTimeUtc) },
  SubmittedStock: {},
  RequestedCloseSheet: {},
  SucceededSaveStock: {},
  FailedSaveStock: { message: Schema.String },
});

export const StockSheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Saved: {},
});

const StockFields = {
  batchNumber: Schema.NullOr(Schema.String),
  expiresAt: Schema.NullOr(Schema.Number),
  packQuantity: Schema.Number,
  unitQuantity: Schema.Number,
};

export class CreateBatch extends Command.Service<CreateBatch>()("products/CreateBatch", {
  args: { productId: ProductId, ...StockFields },
  success: StockSheetMessage,
  invalidates: () => replicaTags(entityKey("batch"), entityKey("stockMovement")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("CreateBatch", input)).pipe(
            Effect.match({
              onFailure: (failure) =>
                StockSheetMessage.FailedSaveStock({ message: failureCopy(failure) }),
              onSuccess: () => StockSheetMessage.SucceededSaveStock(),
            }),
          ),
    ),
  );
}

export class UpdateBatch extends Command.Service<UpdateBatch>()("products/UpdateBatch", {
  args: { id: BatchId, ...StockFields },
  success: StockSheetMessage,
  invalidates: () => replicaTags(entityKey("batch"), entityKey("stockMovement")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("UpdateBatch", input)).pipe(
            Effect.match({
              onFailure: (failure) =>
                StockSheetMessage.FailedSaveStock({ message: failureCopy(failure) }),
              onSuccess: () => StockSheetMessage.SucceededSaveStock(),
            }),
          ),
    ),
  );
}

const expiryDateOf = (timestamp: number | null) => {
  if (timestamp === null) return null;
  const local = new Date(timestamp);
  return DateTime.makeUnsafe(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()));
};

const expiryTimestampOf = (date: DateTime.Utc | null) =>
  date === null
    ? null
    : new Date(
        DateTime.getPartUtc(date, "year"),
        DateTime.getPartUtc(date, "month") - 1,
        DateTime.getPartUtc(date, "day"),
      ).getTime();

const FORM_ID = "stock-form";

export const StockSheetNoDeps = Html.component({
  name: "StockSheet",
  props: Schema.Struct({
    productId: ProductId,
    tracksPacks: Schema.Boolean,
    batch: Schema.NullOr(Batch),
    today: Schema.DateTimeUtc,
  }),
  model: Schema.Struct({ form: StockValidation.State, saving: Schema.Boolean }),
  message: StockSheetMessage,
  events: StockSheetEvents,
}).make({
  init: ($) => ({
    form: StockValidation.init({
      batchNumber: $.props.batch?.batchNumber ?? "",
      expiresAt: expiryDateOf($.props.batch?.expiresAt ?? null),
      packQuantity: $.props.batch === null ? null : $.props.batch.packQuantity,
      unitQuantity: $.props.batch === null ? null : $.props.batch.unitQuantity,
    }),
    saving: false,
  }),
  update: ($, message) => {
    const { batch, productId, tracksPacks } = $.props;
    const edit = (apply: (form: typeof $.model.form) => typeof $.model.form) =>
      $.model.saving ? $.model : $.evolve({ form: apply });
    return StockSheetMessage.match(message, {
      UpdatedBatchNumber: ({ value }) =>
        edit((form) => StockValidation.change(form, "batchNumber", value)),
      UpdatedQuantity: ({ name, value }) =>
        edit((form) => StockValidation.change(form, name, value)),
      ChangedExpiry: ({ date }) => edit((form) => StockValidation.change(form, "expiresAt", date)),
      SubmittedStock: () => {
        const form = StockValidation.submit($.model.form);
        const values = StockValidation.validate(form).value;
        if ($.model.saving || Option.isNone(values)) return $.evolve({ form });
        const value = values.value;
        const packs = value.packQuantity ?? 0;
        const units = value.unitQuantity ?? 0;
        if (batch === null && (tracksPacks ? packs + units : units) < 1) {
          return $.evolve({
            form: StockValidation.reject(
              form,
              tracksPacks
                ? { packQuantity: ["Add at least one pack or loose unit."] }
                : { unitQuantity: ["Add at least one unit."] },
            ),
          });
        }
        const entry = {
          batchNumber: value.batchNumber.trim() || null,
          expiresAt: expiryTimestampOf(value.expiresAt),
          packQuantity: packs,
          unitQuantity: units,
        };
        const saving = $.evolve({ form, saving: true });
        if (batch === null) return saving.run(CreateBatch.make({ productId, ...entry }));
        return saving.run(
          UpdateBatch.make(
            tracksPacks
              ? { id: batch.id, ...entry }
              : {
                  id: batch.id,
                  ...entry,
                  batchNumber: batch.batchNumber,
                  packQuantity: batch.packQuantity,
                },
          ),
        );
      },
      RequestedCloseSheet: () => $.emit(StockSheetEvents.RequestedClose()),
      SucceededSaveStock: () =>
        $.evolve({ saving: false })
          .send(
            ToastProvider,
            Toast.success({
              id: "stock-saved",
              title:
                batch === null
                  ? tracksPacks
                    ? "Batch added"
                    : "Stock added"
                  : tracksPacks
                    ? "Batch updated"
                    : "Stock updated",
            }),
          )
          .emit(StockSheetEvents.Saved()),
      FailedSaveStock: ({ message }) =>
        $.evolve({ saving: false }).send(
          ToastProvider,
          Toast.error({ id: "stock-save-failed", title: message }),
        ),
    });
  },
  view: (h, model) => {
    const { batch, tracksPacks, today } = h.props;
    const { fields } = StockValidation.validate(model.form);
    const values = model.form.values;
    const errorOf = (field: Validation.Field<unknown>) =>
      field._tag === "Invalid" ? field.errors[0] : undefined;
    const adding = batch === null;
    const title = adding ? "Add stock" : tracksPacks ? "Edit batch" : "Edit stock";
    const description = adding
      ? tracksPacks
        ? "Record sealed packs and loose units separately for this batch."
        : "How many arrived, and when they expire."
      : tracksPacks
        ? "Correct the batch number, expiry date or counts. A changed count is recorded as a stock adjustment."
        : "Correct the expiry date or the quantity. A changed count is recorded as a stock adjustment.";

    const quantity = (name: "packQuantity" | "unitQuantity", label: string, autoFocus: boolean) =>
      FormField(h, {
        id: `stock-${name}`,
        label,
        error: errorOf(fields[name]),
        control: [
          NumberField(h, {
            key: name,
            input: h.input
              .attrs({
                id: `stock-${name}`,
                autofocus: autoFocus ? "" : undefined,
                "aria-invalid": fields[name]._tag === "Invalid" ? "true" : undefined,
              })
              .class("text-start"),
            props: {
              value: values[name],
              min: 0,
              step: 1,
              format: { maximumFractionDigits: 0 },
              disabled: model.saving,
            },
            onEmit: (event) =>
              event._tag === "Updated"
                ? StockSheetMessage.UpdatedQuantity({ name, value: event.value })
                : undefined,
            view: (parts) => [parts.group.children(parts.input)],
          }),
        ],
      });

    const expiry = FormField(h, {
      id: "stock-expiresAt",
      label: "Expiry date",
      description: "Month and year, or pick an exact day.",
      control: [
        ExpiryPicker(h, {
          key: "expiry",
          props: {
            id: "stock-expiresAt",
            value: values.expiresAt,
            today,
            disabled: model.saving,
            invalid: fields.expiresAt._tag === "Invalid",
          },
          onEmit: {
            ChangedExpiry: ({ date }) => StockSheetMessage.ChangedExpiry({ date }),
            BlurredExpiry: () => undefined,
          },
        }),
      ],
    });

    const batchNumber = FormField(h, {
      id: "stock-batchNumber",
      label: "Batch number",
      error: errorOf(fields.batchNumber),
      control: [
        Input(h, {
          element: h.input.attrs({
            id: "stock-batchNumber",
            placeholder: "Optional",
            autofocus: "",
            "aria-invalid": fields.batchNumber._tag === "Invalid" ? "true" : undefined,
          }),
          props: { disabled: model.saving, value: values.batchNumber },
          onUpdate: ({ value }) => StockSheetMessage.UpdatedBatchNumber({ value }),
        }),
      ],
    });

    return Sheet(h, {
      key: "sheet",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => StockSheetMessage.RequestedCloseSheet(),
        Settled: () => undefined,
      },
      view: (sheet) =>
        h.div(
          SheetPopup(h, sheet, {
            showCloseButton: false,
            variant: "inset",
            children: [
              SheetHeader(h).children(
                SheetTitle(h, sheet).children(title),
                SheetDescription(h, sheet).children(description),
              ),
              SheetPanel(h).children(
                h.form
                  .attrs({ id: FORM_ID, novalidate: "" })
                  .class("flex flex-col gap-4")
                  .on("submit", StockSheetMessage.SubmittedStock())
                  .children(
                    tracksPacks
                      ? [
                          h.div.class("grid gap-4 sm:grid-cols-2").children(batchNumber, expiry),
                          h.div
                            .class("grid gap-4 sm:grid-cols-2")
                            .children(
                              quantity("packQuantity", "Sealed packs", false),
                              quantity("unitQuantity", "Loose units", false),
                            ),
                        ]
                      : h.div
                          .class("grid gap-4 sm:grid-cols-2")
                          .children(quantity("unitQuantity", "Quantity", true), expiry),
                  ),
              ),
              SheetFooter(h).children(
                Button(h, { variant: "ghost" })
                  .attr("type", "button")
                  .on("click", StockSheetMessage.RequestedCloseSheet())
                  .children("Cancel"),
                Button(h, { loading: model.saving })
                  .attrs({ form: FORM_ID, type: "submit" })
                  .disabled(model.saving)
                  .children(adding ? "Add stock" : "Save changes"),
              ),
            ],
          }),
        ),
    });
  },
});

export const StockSheet = StockSheetNoDeps.pipe(
  Component.provide([CreateBatch.layer, UpdateBatch.layer]),
);
