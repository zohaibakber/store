import { Delete02Icon } from "@hugeicons/core-free-icons";
import { type Batch, Product } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import { format } from "date-fns";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { SaleDraftChange } from "@/domain/SaleDraftChange";
import {
  enteredPrice,
  lineTotal,
  suggestedPrice,
  suggestedRupees,
  type MissingSaleLine,
  type SaleLine,
} from "@/invoices/sale-line";
import { expiryDaysLeft, expiryTone } from "@/lib/expiry";
import { EMPTY, formatCount, formatNumber, pluralize } from "@/lib/format";
import { AUTO_BATCH, SaleDraftLine } from "@/lib/sale-drafts";
import { ClockProvider } from "@/shell/ClockProvider";
import { Button } from "@/ui/Button";
import { NumberField } from "@/ui/NumberField";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import { Skeleton } from "@/ui/Skeleton";
import { TableCell, TableRow } from "@/ui/Table";

const SaleLineProps = Schema.Struct({
  kind: Schema.Literal("ready"),
  key: SaleDraftLine.fields.key,
  product: Product,
  batchId: SaleDraftLine.fields.batchId,
  quantity: SaleDraftLine.fields.quantity,
  quantityUnit: SaleDraftLine.fields.quantityUnit,
  salePrice: Schema.NullOr(Schema.Number),
  elsewhere: Schema.NullOr(Schema.Struct({ units: Schema.Number, sales: Schema.Number })),
});

const SaleLineRowMessage = UiSchema.TaggedEnum({
  PressedRemoveKey: {},
  PressedEnterInField: {},
  ClickedRemoveLine: {},
  RequestedOpenBatchSelect: {},
  RequestedCloseBatchSelect: {},
  PickedBatch: { value: SaleDraftLine.fields.batchId },
  RequestedOpenUnitSelect: {},
  RequestedCloseUnitSelect: {},
  PickedQuantityUnit: { value: SaleDraftLine.fields.quantityUnit },
  UpdatedQuantity: { value: Schema.NullOr(Schema.Number) },
  UpdatedPrice: { value: Schema.NullOr(Schema.Number) },
});

export const SaleLineRowEvents = UiSchema.TaggedEnum({
  Changed: { change: SaleDraftChange },
  Removed: { key: SaleDraftLine.fields.key },
  RequestedFocusSearch: {},
});

const isBatchChoice = Schema.is(SaleDraftLine.fields.batchId);
const isQuantityUnit = Schema.is(SaleDraftLine.fields.quantityUnit);

const QUANTITY_UNITS = [
  { label: "Unit", value: "unit" },
  { label: "Pack", value: "pack" },
] as const;

const batchStock = (line: SaleLine, batch: Batch) =>
  line.quantityUnit === "pack"
    ? batch.packQuantity
    : batch.packQuantity * line.product.unitsPerPack + batch.unitQuantity;

const monthOf = (expiresAt: number | null) =>
  expiresAt === null ? null : format(expiresAt, "MMM ''yy");

const batchLabel = (batch: Batch) => {
  const expiry = monthOf(batch.expiresAt);
  if (batch.batchNumber && expiry) return `${batch.batchNumber} · ${expiry}`;
  if (batch.batchNumber) return batch.batchNumber;
  return expiry ? `Exp ${expiry}` : EMPTY;
};

const expiryLine = (expiry: string, daysLeft: number | null) => {
  if (daysLeft === null) return `Exp ${expiry}`;
  if (daysLeft <= 0) return "Expired";
  return `${daysLeft}d left`;
};

const elsewhereHint = (line: SaleLine) => {
  if (!line.elsewhere || line.elsewhere.units === 0) return null;
  const { sales, units } = line.elsewhere;
  const amount = line.product.category.tracksPacks
    ? formatCount(units, "unit")
    : formatNumber(units);
  return `${amount} in ${sales > 1 ? "other sales" : "another sale"}`;
};

const noop = () => undefined;

const fieldKey = (event: {
  readonly key: string;
  readonly ctrl: boolean;
  readonly meta: boolean;
}) => {
  if (event.key === "Enter" && !event.ctrl && !event.meta) {
    return SaleLineRowMessage.PressedEnterInField();
  }
  return event.key === "Backspace" && (event.ctrl || event.meta)
    ? SaleLineRowMessage.PressedRemoveKey()
    : undefined;
};

export const LineNumber = <M>(h: Html.H<M>, index: number) =>
  TableCell(h).children(
    h.span
      .class("block text-end text-xs text-muted-foreground tabular-nums")
      .children(String(index + 1)),
  );

const removeKey = (event: {
  readonly key: string;
  readonly editable: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
}) =>
  (!event.editable && (event.key === "Delete" || event.key === "Backspace")) ||
  (event.key === "Backspace" && (event.ctrl || event.meta));

export const MissingSaleLineRow = <M>(
  h: Html.H<M>,
  options: { readonly index: number; readonly line: MissingSaleLine; readonly onRemove: M },
) => {
  const { index, line, onRemove } = options;
  return TableRow(h)
    .key(String(line.key))
    .attr("tabindex", "0")
    .attr("data-sale-line", "")
    .attr("data-sale-line-key", String(line.key))
    .attr("aria-invalid", line.kind === "unavailable" ? "true" : undefined)
    .on("keydown", (event) => (removeKey(event) ? onRemove : undefined), {
      preventDefault: true,
    })
    .children(
      LineNumber(h, index),
      line.kind === "loading"
        ? TableCell(h).attr("colspan", "5").children(Skeleton(h).class("h-4 w-48"))
        : TableCell(h)
            .attr("colspan", "5")
            .class("max-w-0")
            .children(
              h.div
                .class("flex min-w-0 items-baseline gap-1.5")
                .children(
                  h.span
                    .class("shrink-0 leading-tight font-medium")
                    .children("Product no longer available"),
                  h.span
                    .attr("role", "alert")
                    .class(
                      "min-w-0 flex-1 basis-0 truncate text-xs leading-tight text-destructive-foreground",
                    )
                    .children("Remove this line to complete the sale."),
                ),
            ),
      TableCell(h)
        .class("ps-3")
        .children(
          h.div
            .class("-my-1.5 flex justify-end")
            .children(
              Button(h, { size: "icon-sm", variant: "ghost" })
                .attr("aria-label", "Remove line")
                .attr("tabindex", "-1")
                .on("click", onRemove)
                .children(Icon(h, Delete02Icon).attr("aria-hidden", "true")),
            ),
        ),
    );
};

export const SaleLineRow = Html.component({
  name: "SaleLineRow",
  props: Schema.Struct({
    line: SaleLineProps,
    error: Schema.NullOr(Schema.String),
    index: Schema.Natural,
  }),
  model: Schema.Struct({ batchOpen: Schema.Boolean, unitOpen: Schema.Boolean }),
  message: SaleLineRowMessage,
  events: SaleLineRowEvents,
  reads: { clock: ClockProvider },
  restore: false,
}).make({
  init: () => ({ batchOpen: false, unitOpen: false }),
  update: ($, message) => {
    const { key, product, quantityUnit } = $.props.line;
    const change = (changes: SaleDraftChange) =>
      $.emit(SaleLineRowEvents.Changed({ change: changes }));
    const remove = () => $.emit(SaleLineRowEvents.Removed({ key }));
    return SaleLineRowMessage.match(message, {
      PressedRemoveKey: remove,
      PressedEnterInField: () => $.emit(SaleLineRowEvents.RequestedFocusSearch()),
      ClickedRemoveLine: remove,
      RequestedOpenBatchSelect: () => $.evolve({ batchOpen: true }),
      RequestedCloseBatchSelect: () => $.evolve({ batchOpen: false }),
      PickedBatch: ({ value }) =>
        $.evolve({ batchOpen: false }).emit(
          SaleLineRowEvents.Changed({
            change: SaleDraftChange.UpdateLine({ key, batchId: value }),
          }),
        ),
      RequestedOpenUnitSelect: () => $.evolve({ unitOpen: true }),
      RequestedCloseUnitSelect: () => $.evolve({ unitOpen: false }),
      PickedQuantityUnit: ({ value }) =>
        $.evolve({ unitOpen: false }).emit(
          SaleLineRowEvents.Changed({
            change: SaleDraftChange.SetLineUnit({ key, quantityUnit: value }),
          }),
        ),
      UpdatedQuantity: ({ value }) => change(SaleDraftChange.UpdateLine({ key, quantity: value })),
      UpdatedPrice: ({ value }) =>
        change(
          SaleDraftChange.UpdateLine({ key, price: enteredPrice(product, quantityUnit, value) }),
        ),
    });
  },
  view: (h, model) => {
    const { error, index, line } = h.props;
    const { product } = line;
    const total = lineTotal(line);
    const suggested = suggestedRupees(product, line.quantityUnit);
    const priceChanged =
      line.salePrice != null && suggested != null && line.salePrice !== suggested;
    const hint = elsewhereHint(line);

    const batches = product.batches.filter(
      (batch) => batchStock(line, batch) > 0 || batch.id === line.batchId,
    );
    const only = batches[0];
    const chosen =
      line.batchId === AUTO_BATCH || batches.some((batch) => batch.id === line.batchId);

    const batchCell = (() => {
      if (batches.length <= 1 && chosen) {
        if (only === undefined)
          return h.span.class("text-xs text-muted-foreground").children(EMPTY);
        const expiry = monthOf(only.expiresAt);
        return h.span
          .class("flex min-w-0 flex-col leading-tight tabular-nums")
          .children(
            h.span.class("truncate text-sm").children(only.batchNumber ?? EMPTY),
            expiry !== null &&
              h.span
                .class("truncate text-xs", expiryTone(only.expiresAt, h.reads.clock.now))
                .children(expiryLine(expiry, expiryDaysLeft(only.expiresAt, h.reads.clock.now))),
          );
      }
      const items: ReadonlyArray<{ readonly label: string; readonly value: string }> = [
        { label: "Auto", value: AUTO_BATCH },
        ...batches.map((batch) => ({ label: batchLabel(batch), value: batch.id })),
        ...(chosen ? [] : [{ label: "Unavailable", value: line.batchId }]),
      ];
      return Select(h, {
        key: "batch",
        props: { open: model.batchOpen, value: line.batchId, items },
        onEmit: {
          RequestedOpen: () => SaleLineRowMessage.RequestedOpenBatchSelect(),
          RequestedClose: () => SaleLineRowMessage.RequestedCloseBatchSelect(),
          Picked: ({ value }) =>
            isBatchChoice(value) ? SaleLineRowMessage.PickedBatch({ value }) : undefined,
          Settled: noop,
        },
        view: (select) =>
          h.div(
            SelectTrigger(h, select, { size: "sm" }).class("w-full min-w-0"),
            SelectPopup(h, select, {
              children: items.map((item) =>
                SelectItem(h, select, { value: item.value, children: [item.label] }),
              ),
            }),
          ),
      });
    })();

    return TableRow(h)
      .attr("tabindex", "0")
      .attr("data-sale-line", "")
      .attr("data-sale-line-key", String(line.key))
      .attr("aria-invalid", error === null ? undefined : "true")
      .on(
        "keydown",
        (event) => (removeKey(event) ? SaleLineRowMessage.PressedRemoveKey() : undefined),
        {
          preventDefault: true,
        },
      )
      .children(
        LineNumber(h, index),
        TableCell(h)
          .class("max-w-0")
          .children(
            h.div
              .class("flex min-w-0 items-baseline gap-1.5")
              .children(
                h.span
                  .class("min-w-0 truncate leading-tight font-medium")
                  .attr("title", product.name)
                  .children(product.name),
                product.strength !== null &&
                  h.span
                    .class("min-w-0 shrink-[4] truncate text-muted-foreground")
                    .children(product.strength),
                error === null
                  ? h.span
                      .class(
                        "min-w-0 flex-1 basis-0 truncate text-xs leading-tight text-muted-foreground",
                      )
                      .children(
                        h.span
                          .class("max-xl:hidden")
                          .children(product.category.name, hint !== null && " · "),
                        hint,
                      )
                  : h.span
                      .attr("role", "alert")
                      .class("shrink-0 text-xs leading-tight text-destructive-foreground")
                      .children(error),
              ),
          ),
        TableCell(h).children(h.div.class("-my-1.5").children(batchCell)),
        TableCell(h).children(
          h.div.class("-my-1.5 flex items-center gap-1").children(
            h.div.class("w-16").children(
              NumberField(h, {
                key: "quantity",
                size: "sm",
                props: {
                  value: line.quantity,
                  min: 1,
                  step: 1,
                  format: { useGrouping: false },
                },
                input: h.input
                  .attr("aria-label", `Quantity of ${product.name}`)
                  .attr("aria-invalid", error === null ? undefined : "true")
                  .attr("class", "text-end")
                  .on("keydown", fieldKey, { preventDefault: true }),
                onEmit: (event) =>
                  event._tag === "Updated"
                    ? SaleLineRowMessage.UpdatedQuantity({ value: event.value })
                    : undefined,
                view: (field) => [field.group.children(field.input)],
              }),
            ),
            product.category.tracksPacks
              ? h.div.class("w-20").children(
                  Select(h, {
                    key: "unit",
                    props: {
                      open: model.unitOpen,
                      value: line.quantityUnit,
                      items: QUANTITY_UNITS,
                    },
                    onEmit: {
                      RequestedOpen: () => SaleLineRowMessage.RequestedOpenUnitSelect(),
                      RequestedClose: () => SaleLineRowMessage.RequestedCloseUnitSelect(),
                      Picked: ({ value }) =>
                        isQuantityUnit(value)
                          ? SaleLineRowMessage.PickedQuantityUnit({ value })
                          : undefined,
                      Settled: noop,
                    },
                    view: (select) =>
                      h.div(
                        SelectTrigger(h, select, { size: "sm" }).class("w-full min-w-0"),
                        SelectPopup(h, select, {
                          children: QUANTITY_UNITS.map((item) =>
                            SelectItem(h, select, { value: item.value, children: [item.label] }),
                          ),
                        }),
                      ),
                  }),
                )
              : h.span
                  .class("text-xs text-muted-foreground")
                  .children(pluralize(line.quantity ?? 0, "unit")),
          ),
        ),
        TableCell(h).children(
          h.div.class("-my-1.5 flex items-center justify-end gap-1.5").children(
            priceChanged &&
              h.span
                .class("text-xs text-muted-foreground tabular-nums line-through")
                .children(formatPrice(suggestedPrice(product, line.quantityUnit))),
            h.div.class("w-16 xl:w-20").children(
              NumberField(h, {
                key: "price",
                size: "sm",
                props: {
                  value: line.salePrice,
                  min: 0,
                  step: 1,
                  format: { maximumFractionDigits: 2, minimumFractionDigits: 0 },
                },
                input: h.input
                  .attr("aria-label", `Unit price of ${product.name} in PKR`)
                  .attr("class", "text-end")
                  .on("keydown", fieldKey, { preventDefault: true }),
                onEmit: (event) =>
                  event._tag === "Updated"
                    ? SaleLineRowMessage.UpdatedPrice({ value: event.value })
                    : undefined,
                view: (field) => [field.group.children(field.input)],
              }),
            ),
          ),
        ),
        TableCell(h).children(
          h.span
            .class("block text-end font-medium tabular-nums")
            .children(total === null ? EMPTY : formatPrice(total)),
        ),
        TableCell(h)
          .class("ps-3")
          .children(
            h.div
              .class("-my-1.5 flex justify-end")
              .children(
                Button(h, { size: "icon-sm", variant: "ghost" })
                  .attr("aria-label", `Remove ${product.name}`)
                  .attr("tabindex", "-1")
                  .on("click", SaleLineRowMessage.ClickedRemoveLine())
                  .children(Icon(h, Delete02Icon).attr("aria-hidden", "true")),
              ),
          ),
      );
  },
});
