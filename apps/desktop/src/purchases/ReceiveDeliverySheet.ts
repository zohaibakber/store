import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import {
  Product,
  PurchaseOrder,
  PurchaseOrderItem,
  purchaseOrderLineRemaining,
  Supplier,
} from "@store/contracts";
import { entityKey, ReceiveDeliveryInput } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";

import { ExpiryPicker } from "@/components/ExpiryPicker";
import { Icon } from "@/components/Icon";
import { invalidationTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { expiryDateOf, expiryTimestampOf } from "@/lib/expiry";
import { EMPTY, formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatLineQuantity, formatOrderNumber, UNKNOWN_SUPPLIER } from "@/purchases/presentation";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import {
  initialReceiveRows,
  MAX_BATCH_NUMBER_LENGTH,
  receiveLineInputs,
  receiveProductsOf,
  rowProblems,
  splitRow,
  summarizeDelivery,
  type ReceiveProduct,
  type ReceiveRow,
} from "@/purchases/receive-lines";
import { ProductsById } from "@/queries/ProductsById";
import { SyncActivity } from "@/queries/SyncActivity";
import { SessionProvider } from "@/session/SessionProvider";
import { Button } from "@/ui/Button";
import { Checkbox } from "@/ui/Checkbox";
import { Frame } from "@/ui/Frame";
import { Input } from "@/ui/Input";
import { Kbd } from "@/ui/Kbd";
import { Label } from "@/ui/Label";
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
import { Spinner } from "@/ui/Spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";

const WHOLE_NUMBER = { maximumFractionDigits: 0, useGrouping: false } as const;
const MONEY = { maximumFractionDigits: 2, useGrouping: false } as const;

const CELL_COLUMNS = ["batch", "packs", "units", "cost"] as const;
const CellColumn = Schema.Literals(CELL_COLUMNS);
type CellColumn = typeof CellColumn.Type;

const Cell = Html.ref("ReceiveCell", "input");

const cellRef = (key: string, column: CellColumn) => Cell.at(`${key}|${column}`);

const focusCell = (key: string, column: CellColumn) =>
  HtmlCommand.focus(cellRef(key, column), () => undefined).pipe(Command.asNoop);

const selectCell = (key: string, column: CellColumn) =>
  HtmlCommand.select(cellRef(key, column), () => undefined).pipe(Command.asNoop);

const Row = Schema.Struct({
  key: Schema.String,
  itemId: PurchaseOrderItem.fields.id,
  batchNumber: Schema.String,
  expiresAt: Schema.NullOr(Schema.Number),
  packs: Schema.NullOr(Schema.Number),
  units: Schema.NullOr(Schema.Number),
  cost: Schema.NullOr(Schema.Number),
});

const ReceiveFormMessage = UiSchema.TaggedEnum({
  UpdatedBatchNumber: { key: Schema.String, value: Schema.String },
  ChangedExpiry: { key: Schema.String, expiresAt: Schema.NullOr(Schema.Number) },
  UpdatedPacks: { key: Schema.String, value: Schema.NullOr(Schema.Number) },
  UpdatedUnits: { key: Schema.String, value: Schema.NullOr(Schema.Number) },
  UpdatedCost: { key: Schema.String, value: Schema.NullOr(Schema.Number) },
  ClickedSplitRow: { key: Schema.String },
  ClickedRemoveRow: { key: Schema.String },
  ToggledClose: { checked: Schema.Boolean },
  PressedCellEnter: { key: Schema.String, column: CellColumn, backwards: Schema.Boolean },
  ClickedReceive: {},
  RequestedCloseSheet: {},
  SucceededReceiveDelivery: { batches: Schema.Number, closed: Schema.Boolean },
  FailedReceiveDelivery: { message: Schema.String },
});

export const ReceiveDeliveryEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Received: {},
});

const decodeReceiveDeliveryInput = Schema.decodeUnknownEffect(ReceiveDeliveryInput);

class ReceiveDelivery extends Command.Service<ReceiveDelivery>()("purchases/ReceiveDelivery", {
  args: { input: Schema.toEncoded(ReceiveDeliveryInput) },
  success: ReceiveFormMessage,
  invalidates: () =>
    invalidationTags(
      entityKey("purchaseOrder"),
      entityKey("purchaseOrderItem"),
      entityKey("batch"),
      entityKey("product"),
      entityKey("stockMovement"),
    ),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ input }) =>
          decodeReceiveDeliveryInput(input).pipe(
            Effect.flatMap((delivery) => command((store) => store("ReceiveDelivery", delivery))),
            Effect.match({
              onFailure: (failure) =>
                ReceiveFormMessage.FailedReceiveDelivery({
                  message:
                    failure._tag === "SchemaError"
                      ? "Check the delivery details and try again."
                      : failureCopy(failure),
                }),
              onSuccess: ({ result }) =>
                ReceiveFormMessage.SucceededReceiveDelivery({
                  batches: result.batches.length,
                  closed: input.close === true,
                }),
            }),
          ),
    ),
  );
}

const productOfItem = (
  order: PurchaseOrder,
  products: ReadonlyMap<string, ReceiveProduct>,
  itemId: string,
): ReceiveProduct | undefined => {
  const item = order.items.find(({ id }) => id === itemId);
  return item === undefined ? undefined : products.get(item.productId);
};

const patchRow = (key: string, patch: Partial<ReceiveRow>) => (rows: ReadonlyArray<ReceiveRow>) =>
  rows.map((row) => (row.key === key ? { ...row, ...patch } : row));

const hasCell = (product: ReceiveProduct | undefined, column: CellColumn) =>
  product !== undefined && (product.tracksPacks || column === "units" || column === "cost");

const firstCell = (
  rows: ReadonlyArray<ReceiveRow>,
  productOf: (itemId: string) => ReceiveProduct | undefined,
) => {
  for (const row of rows) {
    const column = CELL_COLUMNS.find((candidate) => hasCell(productOf(row.itemId), candidate));
    if (column !== undefined) return { key: row.key, column };
  }
  return undefined;
};

const adjacentCell = (
  rows: ReadonlyArray<ReceiveRow>,
  productOf: (itemId: string) => ReceiveProduct | undefined,
  from: { readonly key: string; readonly column: CellColumn; readonly backwards: boolean },
) => {
  const start = rows.findIndex((row) => row.key === from.key);
  if (start < 0) return undefined;
  const step = from.backwards ? -1 : 1;
  for (let index = start + step; index >= 0 && index < rows.length; index += step) {
    const row = rows[index];
    if (row !== undefined && hasCell(productOf(row.itemId), from.column)) return row.key;
  }
  return undefined;
};

const ReceiveDeliveryForm = Html.component({
  name: "ReceiveDeliveryForm",
  props: Schema.Struct({
    order: PurchaseOrder,
    products: Schema.Array(Product),
  }),
  model: Schema.Struct({
    rows: Schema.Array(Row),
    splits: Schema.Number,
    closeChoice: Schema.NullOr(Schema.Boolean),
    pending: Schema.Boolean,
    today: Schema.DateTimeUtc,
  }),
  message: ReceiveFormMessage,
  events: ReceiveDeliveryEvents,
  reads: { session: SessionProvider },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: ($) => {
    const products = receiveProductsOf($.props.products);
    const rows = initialReceiveRows(
      $.props.order.items,
      (item) => products.get(item.productId),
      undefined,
    );
    const model = {
      rows,
      splits: 0,
      closeChoice: null,
      pending: false,
      today: DateTime.nowUnsafe(),
    };
    const target = firstCell(rows, (itemId) => productOfItem($.props.order, products, itemId));
    return target === undefined
      ? $.set(model)
      : $.set(model)
          .run(focusCell(target.key, target.column))
          .run(selectCell(target.key, target.column));
  },
  update: ($, message) => {
    const { order } = $.props;
    const products = receiveProductsOf($.props.products);
    const productOf = (itemId: string) => productOfItem(order, products, itemId);
    const summary = summarizeDelivery(order.items, $.model.rows, productOf);
    const invalid = $.model.rows.some((row) => rowProblems(row).size > 0);
    const closing = $.model.closeChoice ?? summary.completesOrder;
    const gate = purchasingGateOf($.reads.session.workspace, $.queries.activity);
    return ReceiveFormMessage.match(message, {
      UpdatedBatchNumber: ({ key, value }) =>
        $.evolve({ rows: patchRow(key, { batchNumber: value }) }),
      ChangedExpiry: ({ expiresAt, key }) => $.evolve({ rows: patchRow(key, { expiresAt }) }),
      UpdatedPacks: ({ key, value }) => $.evolve({ rows: patchRow(key, { packs: value }) }),
      UpdatedUnits: ({ key, value }) => $.evolve({ rows: patchRow(key, { units: value }) }),
      UpdatedCost: ({ key, value }) =>
        $.evolve({
          rows: patchRow(key, { cost: value === null ? null : Math.round(value * 100) }),
        }),
      ClickedSplitRow: ({ key }) =>
        $.evolve({
          rows: (rows) => splitRow(rows, key, `split:${$.model.splits}`),
          splits: (splits) => splits + 1,
        }),
      ClickedRemoveRow: ({ key }) =>
        $.evolve({ rows: (rows) => rows.filter((row) => row.key !== key) }),
      ToggledClose: ({ checked }) => $.evolve({ closeChoice: checked }),
      PressedCellEnter: ({ backwards, column, key }) => {
        const next = adjacentCell($.model.rows, productOf, { backwards, column, key });
        return next === undefined
          ? $.model
          : $.run(focusCell(next, column)).run(selectCell(next, column));
      },
      ClickedReceive: () =>
        gate.blocked || $.model.pending || invalid || summary.lines === 0
          ? $.model
          : $.evolve({ pending: true }).run(
              ReceiveDelivery.make({
                input: {
                  close: closing,
                  lines: receiveLineInputs($.model.rows, productOf),
                  note: null,
                  orderId: order.id,
                },
              }),
            ),
      RequestedCloseSheet: () => $.emit(ReceiveDeliveryEvents.RequestedClose()),
      SucceededReceiveDelivery: ({ batches, closed }) =>
        $.evolve({ pending: false })
          .send(
            ToastProvider,
            Toast.success({
              description: closed ? "The order is now closed." : undefined,
              id: "delivery-received",
              title: `${formatCount(batches, "batch", "batches")} received on order ${formatOrderNumber(order.orderNumber)}`,
            }),
          )
          .emit(ReceiveDeliveryEvents.Received()),
      FailedReceiveDelivery: ({ message }) =>
        $.evolve({ pending: false }).send(
          ToastProvider,
          Toast.error({ id: "delivery-failed", title: message }),
        ),
    });
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts(
      [
        {
          key: "Enter",
          message: ReceiveFormMessage.ClickedReceive(),
          mod: true,
          whileTyping: true,
        },
      ],
      { preventDefault: true },
    ),
  ],
  view: (h, model) => {
    const { order } = h.props;
    const products = receiveProductsOf(h.props.products);
    const productOf = (itemId: string) => productOfItem(order, products, itemId);
    const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
    const summary = summarizeDelivery(order.items, model.rows, productOf);
    const invalid = model.rows.some((row) => rowProblems(row).size > 0);
    const closing = model.closeChoice ?? summary.completesOrder;
    const canReceive = !gate.blocked && !model.pending && !invalid && summary.lines > 0;
    const firstRowOfItem = new Map<string, string>();
    for (const row of model.rows) {
      if (!firstRowOfItem.has(row.itemId)) firstRowOfItem.set(row.itemId, row.key);
    }
    const status =
      summary.lines === 0
        ? "Enter what arrived on at least one line"
        : invalid
          ? "Fix the highlighted fields"
          : `${formatCount(summary.lines, "batch", "batches")} · ${formatCount(summary.baseUnits, "unit")} · ${formatPrice(summary.cost)}`;

    const enterKey = (row: ReceiveRow, column: CellColumn) => (event: Html.KeyPayload) =>
      event.key === "Enter" && !event.ctrl && !event.meta && !event.alt
        ? ReceiveFormMessage.PressedCellEnter({ key: row.key, column, backwards: event.shift })
        : undefined;

    const count = (row: ReceiveRow, kind: "packs" | "units", label: string, invalid: boolean) =>
      NumberField(h, {
        key: `${kind}-${row.key}`,
        size: "sm",
        props: { format: WHOLE_NUMBER, min: 0, step: 1, value: row[kind] },
        onEmit: {
          Updated: ({ value }) =>
            kind === "packs"
              ? ReceiveFormMessage.UpdatedPacks({ key: row.key, value })
              : ReceiveFormMessage.UpdatedUnits({ key: row.key, value }),
          Committed: () => undefined,
        },
        input: h.input
          .ref(cellRef(row.key, kind))
          .attrs({
            "aria-invalid": invalid ? "true" : undefined,
            "aria-label": label,
            placeholder: "0",
          })
          .on("keydown", enterKey(row, kind)),
        view: (field) => [field.group.children(field.input)],
      });

    const lineRow = (row: ReceiveRow) => {
      const item = order.items.find(({ id }) => id === row.itemId);
      if (item === undefined) return [];
      const product = productOf(row.itemId);
      const extra = firstRowOfItem.get(row.itemId) !== row.key;
      if (product === undefined) {
        return [
          TableRow(h)
            .key(row.key)
            .children(
              TableCell(h)
                .class("max-w-0")
                .children(h.span.class("block truncate font-medium").children(item.productName)),
              TableCell(h)
                .attr("colspan", "6")
                .children(
                  h.span
                    .class("text-sm text-muted-foreground")
                    .children("This product no longer exists, so its line cannot be received."),
                ),
            ),
        ];
      }
      const remaining = purchaseOrderLineRemaining(item);
      const entered = summary.enteredByItem.get(row.itemId) ?? 0;
      const over = entered - remaining;
      const problems = rowProblems(row);
      const muted = h.span.class("text-muted-foreground").children(EMPTY);
      return [
        TableRow(h)
          .key(row.key)
          .children(
            TableCell(h)
              .class("max-w-0")
              .children(
                extra
                  ? h.span
                      .class("block truncate ps-3 text-sm text-muted-foreground")
                      .children("Another batch")
                  : h.div
                      .class("flex min-w-0 flex-col gap-0.5")
                      .children(
                        h.span
                          .class("truncate leading-tight font-medium")
                          .children(item.productName),
                        h.span
                          .class(
                            cn(
                              "truncate text-xs leading-tight tabular-nums",
                              over > 0 ? "text-warning-foreground" : "text-muted-foreground",
                            ),
                          )
                          .children(
                            over > 0
                              ? `${formatCount(over, "unit")} more than the ${formatCount(remaining, "unit")} due`
                              : `${formatLineQuantity(item)} ordered · ${formatCount(remaining, "unit")} due`,
                          ),
                      ),
              ),
            TableCell(h).children(
              product.tracksPacks
                ? Input(h, {
                    size: "sm",
                    props: { value: row.batchNumber },
                    onUpdate: ({ value }) =>
                      ReceiveFormMessage.UpdatedBatchNumber({ key: row.key, value }),
                    element: h.input
                      .ref(cellRef(row.key, "batch"))
                      .attrs({
                        "aria-invalid": problems.has("batchNumber") ? "true" : undefined,
                        "aria-label": `Batch number of ${item.productName}`,
                        autocomplete: "off",
                        maxlength: String(MAX_BATCH_NUMBER_LENGTH),
                        placeholder: "Optional",
                      })
                      .on("keydown", enterKey(row, "batch")),
                  })
                : muted,
            ),
            TableCell(h).children(
              ExpiryPicker(h, {
                key: `expiry-${row.key}`,
                props: {
                  today: model.today,
                  value: expiryDateOf(row.expiresAt),
                },
                onEmit: {
                  ChangedExpiry: ({ date }) =>
                    ReceiveFormMessage.ChangedExpiry({
                      key: row.key,
                      expiresAt: expiryTimestampOf(date),
                    }),
                  BlurredExpiry: () => undefined,
                },
              }),
            ),
            TableCell(h).children(
              product.tracksPacks
                ? count(
                    row,
                    "packs",
                    `Packs of ${item.productName} received`,
                    problems.has("quantity"),
                  )
                : muted,
            ),
            TableCell(h).children(
              count(
                row,
                "units",
                `Units of ${item.productName} received`,
                problems.has("quantity"),
              ),
            ),
            TableCell(h).children(
              NumberField(h, {
                key: `cost-${row.key}`,
                size: "sm",
                props: {
                  format: MONEY,
                  min: 0,
                  step: 1,
                  value: row.cost === null ? null : row.cost / 100,
                },
                onEmit: {
                  Updated: ({ value }) => ReceiveFormMessage.UpdatedCost({ key: row.key, value }),
                  Committed: () => undefined,
                },
                input: h.input
                  .ref(cellRef(row.key, "cost"))
                  .attrs({
                    "aria-invalid": problems.has("cost") ? "true" : undefined,
                    "aria-label": `Cost of ${item.productName}`,
                    placeholder: EMPTY,
                  })
                  .on("keydown", enterKey(row, "cost")),
                view: (field) => [field.group.children(field.input.class("text-end"))],
              }),
            ),
            TableCell(h).children(
              h.div.class("flex justify-end").children(
                extra
                  ? Button(h, { size: "icon-xs", variant: "ghost" })
                      .attr("aria-label", `Remove this batch of ${item.productName}`)
                      .on("click", ReceiveFormMessage.ClickedRemoveRow({ key: row.key }))
                      .children(Icon(h, Cancel01Icon))
                  : Button(h, { size: "icon-xs", variant: "ghost" })
                      .attr("aria-label", `Add another batch of ${item.productName}`)
                      .on("click", ReceiveFormMessage.ClickedSplitRow({ key: row.key }))
                      .children(Icon(h, Add01Icon)),
              ),
            ),
          ),
      ];
    };

    return h.div.class("contents").children(
      SheetPanel(h).children(
        h.div.class("flex flex-col gap-4").children(
          PurchasingGateNotice(h, gate),
          Frame(h).children(
            Table(h, { variant: "card" })
              .class("table-fixed")
              .children(
                TableHeader(h).children(
                  TableRow(h).children(
                    TableHead(h).class("h-8").children("Product"),
                    TableHead(h).class("h-8 w-32").children("Batch"),
                    TableHead(h).class("h-8 w-36").children("Expiry"),
                    TableHead(h).class("h-8 w-20").children("Packs"),
                    TableHead(h).class("h-8 w-20").children("Units"),
                    TableHead(h)
                      .class("h-8 w-28")
                      .children(h.span.class("block text-end").children("Cost")),
                    TableHead(h)
                      .class("h-8 w-10")
                      .children(h.span.class("sr-only").children("Batches")),
                  ),
                ),
                TableBody(h).children(model.rows.flatMap(lineRow)),
              ),
          ),
        ),
      ),
      SheetFooter(h)
        .class("sm:items-center sm:justify-between")
        .children(
          h.div.class("flex min-w-0 flex-col gap-1.5").children(
            Label(h).children(
              Checkbox(h, {
                key: "close",
                props: { checked: closing },
                onEmit: { Toggled: ({ checked }) => ReceiveFormMessage.ToggledClose({ checked }) },
              }),
              "Close the order after this delivery",
            ),
            h.p.class("truncate text-sm text-muted-foreground tabular-nums").children(status),
          ),
          h.div
            .class("flex gap-2")
            .children(
              Button(h, { size: "sm", variant: "ghost" })
                .on("click", ReceiveFormMessage.RequestedCloseSheet())
                .children("Cancel"),
              Button(h, { size: "sm", loading: model.pending })
                .attr("aria-keyshortcuts", "Control+Enter")
                .disabled(!canReceive)
                .on("click", ReceiveFormMessage.ClickedReceive())
                .children("Receive delivery"),
            ),
        ),
    );
  },
});

const ReceiveSheetMessage = UiSchema.TaggedEnum({
  RequestedCloseSheet: {},
});

export const ReceiveDeliverySheetEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
});

export const ReceiveDeliverySheetNoDeps = Html.component({
  name: "ReceiveDeliverySheet",
  props: Schema.Struct({
    order: PurchaseOrder,
    supplier: Schema.NullOr(Supplier),
  }),
  model: Schema.Struct({}),
  message: ReceiveSheetMessage,
  events: ReceiveDeliverySheetEvents,
  queries: {
    products: {
      query: ProductsById,
      args: ({ props }) => ({
        ids: Arr.sort(Arr.dedupe(props.order.items.map((item) => item.productId)), Order.String),
      }),
    },
  },
}).make({
  init: () => ({}),
  update: ($, message) =>
    ReceiveSheetMessage.match(message, {
      RequestedCloseSheet: () => $.emit(ReceiveDeliverySheetEvents.RequestedClose()),
    }),
  view: (h) => {
    const { order, supplier } = h.props;
    return Sheet(h, {
      key: "sheet",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => ReceiveSheetMessage.RequestedCloseSheet(),
        Settled: () => undefined,
      },
      view: (sheet) =>
        h.div(
          SheetPopup(h, sheet, {
            class: "sm:max-w-4xl",
            showCloseButton: false,
            variant: "inset",
            children: [
              SheetHeader(h).children(
                SheetTitle(h, sheet).children("Receive delivery"),
                SheetDescription(h, sheet).children(
                  `Order ${formatOrderNumber(order.orderNumber)} from ${supplier?.name ?? UNKNOWN_SUPPLIER}. Leave a line empty to skip it. `,
                  Kbd(h).children("Ctrl"),
                  " ",
                  Kbd(h).children("Enter"),
                  " saves.",
                ),
              ),
              AsyncResult.match(h.queries.products, {
                onInitial: () =>
                  SheetPanel(h).children(
                    h.div.class("flex h-48 items-center justify-center").children(Spinner(h)),
                  ),
                onFailure: () =>
                  SheetPanel(h).children(
                    h.p
                      .class("text-sm text-destructive-foreground")
                      .children("The delivery form could not be loaded. Close it and try again."),
                  ),
                onSuccess: ({ value: products }) =>
                  ReceiveDeliveryForm(h, {
                    key: "form",
                    props: { order, products },
                    onEmit: {
                      RequestedClose: () => ReceiveSheetMessage.RequestedCloseSheet(),
                      Received: () => ReceiveSheetMessage.RequestedCloseSheet(),
                    },
                  }),
              }),
            ],
          }),
        ),
    });
  },
});

export const ReceiveDeliverySheet = ReceiveDeliverySheetNoDeps.pipe(
  Component.provide([ReceiveDelivery.layer, ProductsById.layer, SyncActivity.layer]),
);
