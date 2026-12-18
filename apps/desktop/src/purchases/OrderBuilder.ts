import { Cancel01Icon, Search01Icon, ShoppingBasket01Icon } from "@hugeicons/core-free-icons";
import {
  Money,
  ProductId,
  PurchaseOrderId,
  PurchaseOrderItem,
  sumMoney,
  Supplier,
  SupplierId,
} from "@store/contracts";
import type { CategoryRow, ProductRow } from "@store/contracts/entity-rows";
import { entityKey } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Component, Head, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { canonicalIds } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { productsOnOrder } from "@/inventory/purchasing";
import { EMPTY, formatCount, pluralize } from "@/lib/format";
import { draftLineCost, quantityNoun } from "@/purchases/presentation";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { SupplierPicker } from "@/purchases/SupplierPicker";
import { LearnedSupplierIds } from "@/queries/LearnedSupplierIds";
import { OpenOrderLines } from "@/queries/OpenOrderLines";
import { ProductsById } from "@/queries/ProductsById";
import { SearchProductStock } from "@/queries/SearchProductStock";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { SessionProvider } from "@/session/SessionProvider";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@/ui/Autocomplete";
import { Button } from "@/ui/Button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";
import { NumberField } from "@/ui/NumberField";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/ui/Sheet";
import { Table, TableBody, TableCell, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";

const RESULT_LIMIT = 20;
const UNASSIGNED = "unassigned";

export const BuilderLine = Schema.Struct({
  productId: ProductId,
  quantity: Schema.NullOr(Schema.Number),
  quantityType: PurchaseOrderItem.fields.quantityType,
  supplierId: Schema.optional(Schema.NullOr(SupplierId)),
});
export type BuilderLine = typeof BuilderLine.Type;

interface ResolvedLine extends BuilderLine {
  readonly name: string;
  readonly unitsPerPack: number;
  readonly tracksPacks: boolean;
  readonly packCost: Money | null;
}

const Draft = Schema.Struct({
  supplierId: SupplierId,
  productIds: Schema.Array(ProductId),
  lines: Schema.Array(
    Schema.Struct({
      productId: ProductId,
      quantity: Schema.Number,
      quantityType: PurchaseOrderItem.fields.quantityType,
    }),
  ),
});

const Created = Schema.Struct({
  orderId: PurchaseOrderId,
  productIds: Schema.Array(ProductId),
});

const OrderBuilderMessage = UiSchema.TaggedEnum({
  UpdatedProductSearch: { value: Schema.String, reason: Schema.String },
  RequestedOpenProductSearch: {},
  RequestedCloseProductSearch: {},
  UpdatedLineQuantity: { productId: ProductId, quantity: Schema.NullOr(Schema.Number) },
  RequestedOpenUnitSelect: { productId: ProductId },
  RequestedCloseUnitSelect: {},
  PickedLineUnit: { productId: ProductId, quantityType: PurchaseOrderItem.fields.quantityType },
  PickedLineSupplier: { productIds: Schema.Array(ProductId), supplierId: SupplierId },
  ClickedRemoveLine: { productId: ProductId },
  ClickedCreateOrders: {},
  RequestedCloseBuilder: {},
  SucceededSaveOrderDrafts: { created: Schema.Array(Created) },
  FailedSaveOrderDrafts: { message: Schema.String, created: Schema.Array(Created) },
});

export const OrderBuilderEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  Created: { orderIds: Schema.Array(PurchaseOrderId), productIds: Schema.Array(ProductId) },
});

export class SaveOrderDrafts extends Command.Service<SaveOrderDrafts>()(
  "purchases/SaveOrderDrafts",
  {
    args: { drafts: Schema.Array(Draft) },
    success: OrderBuilderMessage,
    invalidates: () => replicaTags(entityKey("purchaseOrder"), entityKey("purchaseOrderItem")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ drafts }) =>
          Effect.reduce(
            drafts,
            () => ({ created: Arr.empty<typeof Created.Type>(), failure: Option.none<string>() }),
            (progress, { lines, productIds, supplierId }) =>
              Option.isSome(progress.failure)
                ? Effect.succeed(progress)
                : command((store) => store("SaveOrderDraft", { supplierId, lines })).pipe(
                    Effect.match({
                      onFailure: (failure) => ({
                        ...progress,
                        failure: Option.some(failureCopy(failure)),
                      }),
                      onSuccess: ({ result }) => ({
                        ...progress,
                        created: [...progress.created, { orderId: result.order.id, productIds }],
                      }),
                    }),
                  ),
          ).pipe(
            Effect.map(({ created, failure }) =>
              Option.match(failure, {
                onNone: () => OrderBuilderMessage.SucceededSaveOrderDrafts({ created }),
                onSome: (message) =>
                  OrderBuilderMessage.FailedSaveOrderDrafts({ created, message }),
              }),
            ),
          ),
    ),
  );
}

const quantityItems = [
  { label: "Pack", value: "pack" },
  { label: "Unit", value: "unit" },
];

const lineOfProduct = (
  product: typeof ProductRow.Type,
  category: typeof CategoryRow.Type,
): BuilderLine => ({
  productId: product.id,
  quantity: 1,
  quantityType: category.tracksPacks ? "pack" : "unit",
});

const isOrderable = (quantity: number | null): quantity is number =>
  quantity !== null && Number.isInteger(quantity) && quantity >= 1;

const lineCost = (line: ResolvedLine) =>
  isOrderable(line.quantity) ? draftLineCost(line, line.quantity) : null;

const groupTotal = (lines: ReadonlyArray<ResolvedLine>) => sumMoney(lines.map(lineCost));

interface BuilderGroup<L extends BuilderLine> {
  readonly key: string;
  readonly supplier: Supplier | null;
  readonly lines: ReadonlyArray<L>;
}

const groupsOf = <L extends BuilderLine>(
  lines: ReadonlyArray<L>,
  suppliers: ReadonlyArray<Supplier>,
  learned: ReadonlyMap<ProductId, SupplierId>,
): ReadonlyArray<BuilderGroup<L>> => {
  const known = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const grouped = new Map<string, { supplier: Supplier | null; lines: Array<L> }>();
  for (const line of lines) {
    const supplierId =
      line.supplierId === undefined ? (learned.get(line.productId) ?? null) : line.supplierId;
    const supplier = supplierId === null ? null : (known.get(supplierId) ?? null);
    const key = supplier?.id ?? UNASSIGNED;
    const group = grouped.get(key);
    if (group === undefined) grouped.set(key, { supplier, lines: [line] });
    else group.lines.push(line);
  }
  return Arr.map(Arr.fromIterable(grouped), ([key, group]) => ({ key, ...group })).sort(
    (left, right) =>
      left.supplier === null
        ? -1
        : right.supplier === null
          ? 1
          : left.supplier.name.localeCompare(right.supplier.name),
  );
};

const productIdsOf = (lines: ReadonlyArray<BuilderLine>) =>
  canonicalIds(lines.map((line) => line.productId));

export const OrderBuilderNoDeps = Html.component({
  name: "OrderBuilder",
  props: Schema.Struct({ seed: Schema.optional(Schema.Array(BuilderLine)) }),
  model: Schema.Struct({
    lines: Schema.Array(BuilderLine),
    search: Schema.String,
    searchOpen: Schema.Boolean,
    unitSelect: Schema.NullOr(ProductId),
    creating: Schema.Boolean,
  }),
  message: OrderBuilderMessage,
  events: OrderBuilderEvents,
  reads: { session: SessionProvider },
  queries: {
    suppliers: { query: Suppliers, args: () => ({}) },
    activity: { query: SyncActivity, args: () => ({}) },
    products: {
      query: ProductsById,
      args: ({ model }) =>
        model.lines.length === 0 ? undefined : { ids: productIdsOf(model.lines) },
    },
    found: {
      query: SearchProductStock,
      debounce: "150 millis",
      args: ({ model }) =>
        Str.hasNonWhitespace(model.search)
          ? { limit: RESULT_LIMIT, query: model.search.trim() }
          : undefined,
    },
    learned: {
      query: LearnedSupplierIds,
      args: ({ model }) =>
        model.lines.length === 0 ? undefined : { productIds: productIdsOf(model.lines) },
    },
    onOrder: {
      query: OpenOrderLines,
      args: ({ model }) =>
        model.lines.length === 0 ? undefined : { productIds: productIdsOf(model.lines) },
    },
  },
}).make({
  init: ($) => ({
    lines: $.props.seed ?? [],
    search: "",
    searchOpen: false,
    unitSelect: null,
    creating: false,
  }),
  update: ($, message) => {
    const patchLine = (productId: ProductId, patch: Partial<BuilderLine>) =>
      $.evolve({
        lines: Arr.map((line) => (line.productId === productId ? { ...line, ...patch } : line)),
      });
    return OrderBuilderMessage.match(message, {
      UpdatedProductSearch: ({ reason, value }) => {
        if (reason !== "item-press") return $.evolve({ search: value });
        const found = AsyncResult.value($.queries.found);
        const product = Option.flatMapNullishOr(found, ({ products }) =>
          products.find((candidate) => candidate.id === value || candidate.name === value),
        );
        const category = Option.flatMapNullishOr(found, ({ categories }) =>
          Option.match(product, {
            onNone: () => undefined,
            onSome: ({ categoryId }) => categories.find(({ id }) => id === categoryId),
          }),
        );
        return Option.match(Option.all({ category, product }), {
          onNone: () => $.evolve({ search: "" }),
          onSome: ({ category, product }) =>
            $.model.lines.some((line) => line.productId === product.id)
              ? $.evolve({ search: "", searchOpen: false }).send(
                  ToastProvider,
                  Toast.info({
                    id: "builder-duplicate",
                    title: `${product.name} is already on this order`,
                  }),
                )
              : $.evolve({
                  lines: Arr.append(lineOfProduct(product, category)),
                  search: "",
                  searchOpen: false,
                }),
        });
      },
      RequestedOpenProductSearch: () => $.evolve({ searchOpen: true }),
      RequestedCloseProductSearch: () => $.evolve({ searchOpen: false }),
      UpdatedLineQuantity: ({ productId, quantity }) => patchLine(productId, { quantity }),
      RequestedOpenUnitSelect: ({ productId }) => $.evolve({ unitSelect: productId }),
      RequestedCloseUnitSelect: () => $.evolve({ unitSelect: null }),
      PickedLineUnit: ({ productId, quantityType }) =>
        patchLine(productId, { quantityType }).evolve({ unitSelect: null }),
      PickedLineSupplier: ({ productIds, supplierId }) =>
        $.evolve({
          lines: Arr.map((line) =>
            productIds.includes(line.productId) ? { ...line, supplierId } : line,
          ),
        }),
      ClickedRemoveLine: ({ productId }) =>
        $.evolve({ lines: Arr.filter((line) => line.productId !== productId) }),
      ClickedCreateOrders: () => {
        const suppliers = Option.getOrElse(AsyncResult.value($.queries.suppliers), () => []);
        const learned = learnedOf($.queries.learned);
        const drafts = groupsOf($.model.lines, suppliers, learned).flatMap((group) =>
          group.supplier === null
            ? []
            : [
                {
                  supplierId: group.supplier.id,
                  productIds: group.lines.map((line) => line.productId),
                  lines: group.lines.flatMap(({ productId, quantity, quantityType }) =>
                    isOrderable(quantity) ? [{ productId, quantity, quantityType }] : [],
                  ),
                },
              ],
        );
        return $.model.creating || drafts.length === 0
          ? $.model
          : $.evolve({ creating: true }).run(SaveOrderDrafts.make({ drafts }));
      },
      RequestedCloseBuilder: () => $.emit(OrderBuilderEvents.RequestedClose()),
      SucceededSaveOrderDrafts: ({ created }) =>
        $.evolve({ creating: false })
          .send(
            ToastProvider,
            Toast.success({
              id: "drafts-created",
              title: `${formatCount(created.length, "draft order")} created`,
            }),
          )
          .emit(
            OrderBuilderEvents.Created({
              orderIds: created.map(({ orderId }) => orderId),
              productIds: created.flatMap(({ productIds }) => productIds),
            }),
          ),
      FailedSaveOrderDrafts: ({ created, message }) =>
        $.evolve({
          creating: false,
          lines: Arr.filter(
            (line) => !created.some(({ productIds }) => productIds.includes(line.productId)),
          ),
        }).send(ToastProvider, Toast.error({ id: "drafts-failed", title: message })),
    });
  },
  head: () => [Head.title("New purchase order")],
  subscriptions: () => [
    HtmlSubscription.shortcuts(
      [
        {
          key: "Enter",
          message: OrderBuilderMessage.ClickedCreateOrders(),
          mod: true,
          whileTyping: true,
        },
      ],
      { preventDefault: true },
    ),
  ],
  view: (h, model) => {
    const suppliers = Option.getOrElse(AsyncResult.value(h.queries.suppliers), () => []);
    const learned = learnedOf(h.queries.learned);
    const onOrder = productsOnOrder(
      Option.getOrElse(AsyncResult.value(h.queries.onOrder), () => ({ orders: [], lines: [] })),
    );
    const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
    const products = new Map(
      Option.getOrElse(AsyncResult.value(h.queries.products), () => []).map((product) => [
        product.id,
        product,
      ]),
    );
    const lines = model.lines.flatMap((line): ReadonlyArray<ResolvedLine> => {
      const product = products.get(line.productId);
      return product === undefined
        ? []
        : [
            {
              ...line,
              name: product.name,
              unitsPerPack: product.unitsPerPack,
              tracksPacks: product.category.tracksPacks,
              packCost: product.purchasePrice,
            },
          ];
    });
    const resolving = lines.length < model.lines.length;
    const groups = groupsOf(lines, suppliers, learned);
    const unassigned = groups.find((group) => group.supplier === null)?.lines.length ?? 0;
    const orderCount = groups.length - (unassigned > 0 ? 1 : 0);
    const invalid = model.lines.some((line) => !isOrderable(line.quantity));
    const loadingLearned = model.lines.length > 0 && AsyncResult.isInitial(h.queries.learned);
    const canCreate =
      !gate.blocked &&
      !model.creating &&
      !resolving &&
      model.lines.length > 0 &&
      unassigned === 0 &&
      !invalid;
    const summary =
      model.lines.length === 0
        ? ""
        : unassigned > 0
          ? `${formatCount(unassigned, "line")} still ${unassigned === 1 ? "needs" : "need"} a supplier`
          : invalid
            ? "Enter a quantity of at least 1 on every line"
            : `${formatCount(model.lines.length, "line")} · est. ${formatPrice(groupTotal(lines))}`;

    const found = Option.getOrElse(AsyncResult.value(h.queries.found), () => ({
      batches: [],
      categories: [],
      products: [],
    }));
    const categories = new Map(found.categories.map((category) => [category.id, category]));
    const results = Str.hasNonWhitespace(model.search) ? found.products : [];

    const productSearch = Autocomplete(h, {
      key: "product-search",
      props: {
        autoHighlight: "always",
        filter: "none",
        items: results.map((product) => ({ label: product.name, value: String(product.id) })),
        open: model.searchOpen,
        value: model.search,
      },
      onEmit: {
        RequestedOpen: () => OrderBuilderMessage.RequestedOpenProductSearch(),
        RequestedClose: () => OrderBuilderMessage.RequestedCloseProductSearch(),
        Updated: ({ reason, value }) => OrderBuilderMessage.UpdatedProductSearch({ reason, value }),
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (autocomplete) =>
        h.div(
          AutocompleteInput(h, autocomplete, {
            placeholder: "Search products to add…",
            showClear: true,
            startAddon: Icon(h, Search01Icon).attr("aria-hidden", "true"),
          }),
          AutocompletePopup(h, autocomplete, {
            children: [
              AutocompleteEmpty(h, autocomplete).children("No matching products."),
              AutocompleteList(h, autocomplete).children(
                results.map((product) =>
                  AutocompleteItem(h, autocomplete, { value: String(product.id) }).children(
                    h.span
                      .class("flex min-w-0 flex-1 items-baseline gap-1.5")
                      .children(
                        h.span.class("min-w-0 truncate").children(product.name),
                        product.strength !== null &&
                          product.strength !== "" &&
                          h.span.class("shrink-0 text-muted-foreground").children(product.strength),
                        h.span
                          .class("min-w-0 flex-1 basis-0 truncate text-xs text-muted-foreground")
                          .children(categories.get(product.categoryId)?.name ?? ""),
                      ),
                    h.span
                      .class("ms-3 text-muted-foreground tabular-nums")
                      .children(formatPrice(product.purchasePrice)),
                  ),
                ),
              ),
            ],
          }),
        ),
    });

    const supplierPicker = (
      key: string,
      label: string,
      value: SupplierId | null,
      productIds: ReadonlyArray<ProductId>,
      placeholder?: string,
    ) =>
      SupplierPicker(h, {
        key,
        props: {
          canCreate: !gate.blocked,
          label,
          placeholder,
          suppliers,
          value,
        },
        onEmit: {
          Picked: ({ supplierId }) =>
            OrderBuilderMessage.PickedLineSupplier({ productIds, supplierId }),
        },
      });

    const lineRow = (line: ResolvedLine, supplier: Supplier | null) => {
      const cost = lineCost(line);
      const onOrderUnits = onOrder.get(line.productId)?.onOrderBaseUnits ?? 0;
      const details = [
        ...(line.tracksPacks && line.unitsPerPack > 1 ? [`${line.unitsPerPack} per pack`] : []),
        ...(onOrderUnits > 0 ? [`${formatCount(onOrderUnits, "unit")} already on order`] : []),
      ];
      return TableRow(h)
        .key(line.productId)
        .children(
          TableCell(h)
            .class("w-full max-w-0")
            .children(
              h.div
                .class("flex min-w-0 flex-col gap-0.5")
                .children(
                  h.span
                    .attr("title", line.name)
                    .class("truncate leading-tight font-medium")
                    .children(line.name),
                  details.length > 0 &&
                    h.span
                      .class("truncate text-xs leading-tight text-muted-foreground tabular-nums")
                      .children(details.join(" · ")),
                ),
            ),
          TableCell(h)
            .class("w-48")
            .children(
              h.div.class("flex items-center gap-1").children(
                h.div.class("w-16").children(
                  NumberField(h, {
                    key: `quantity-${line.productId}`,
                    size: "sm",
                    props: {
                      format: { useGrouping: false },
                      min: 1,
                      step: 1,
                      value: line.quantity,
                    },
                    onEmit: {
                      Updated: ({ value }) =>
                        OrderBuilderMessage.UpdatedLineQuantity({
                          productId: line.productId,
                          quantity: value,
                        }),
                      Committed: () => undefined,
                    },
                    input: h.input.attrs({
                      "aria-invalid": isOrderable(line.quantity) ? undefined : "true",
                      "aria-label": `Quantity of ${line.name}`,
                    }),
                    view: (field) => [field.group.children(field.input)],
                  }),
                ),
                line.tracksPacks
                  ? Select(h, {
                      key: `unit-${line.productId}`,
                      props: {
                        items: quantityItems,
                        open: model.unitSelect === line.productId,
                        value: line.quantityType,
                      },
                      onEmit: {
                        RequestedOpen: () =>
                          OrderBuilderMessage.RequestedOpenUnitSelect({
                            productId: line.productId,
                          }),
                        RequestedClose: () => OrderBuilderMessage.RequestedCloseUnitSelect(),
                        Picked: ({ value }) =>
                          OrderBuilderMessage.PickedLineUnit({
                            productId: line.productId,
                            quantityType: value === "unit" ? "unit" : "pack",
                          }),
                        Settled: () => undefined,
                      },
                      view: (select) =>
                        h.div.class("w-24").children(
                          SelectTrigger(h, select, { size: "sm" })
                            .attr("aria-label", `Quantity unit of ${line.name}`)
                            .class("min-w-0"),
                          SelectPopup(h, select, {
                            children: quantityItems.map(({ label, value }) =>
                              SelectItem(h, select, { children: [label], value }),
                            ),
                          }),
                        ),
                    })
                  : h.span
                      .class("text-xs text-muted-foreground")
                      .children(pluralize(line.quantity ?? 0, quantityNoun(line.quantityType))),
              ),
            ),
          TableCell(h)
            .class("w-36")
            .children(
              h.span
                .class(
                  cost === null
                    ? "block text-end text-muted-foreground tabular-nums"
                    : "block text-end tabular-nums",
                )
                .children(cost === null ? EMPTY : formatPrice(cost)),
            ),
          TableCell(h).children(
            h.div
              .class("w-40")
              .children(
                supplierPicker(
                  `supplier-${line.productId}`,
                  `Supplier for ${line.name}`,
                  supplier?.id ?? null,
                  [line.productId],
                ),
              ),
          ),
          TableCell(h).children(
            h.div.class("flex justify-end").children(
              Button(h, { size: "icon-xs", variant: "ghost" })
                .attr("aria-label", `Remove ${line.name}`)
                .on("click", OrderBuilderMessage.ClickedRemoveLine({ productId: line.productId }))
                .children(Icon(h, Cancel01Icon).attr("aria-hidden", "true")),
            ),
          ),
        );
    };

    const groupCard = (group: BuilderGroup<ResolvedLine>) =>
      FrameCard(h, {
        table: true,
        title: group.supplier?.name ?? "Needs a supplier",
        description: `${formatCount(group.lines.length, "line")} · est. ${formatPrice(groupTotal(group.lines))}`,
        action:
          group.supplier === null
            ? [
                h.div.class("w-56").children(
                  supplierPicker(
                    "assign-all",
                    "Supplier for all unassigned lines",
                    null,
                    group.lines.map((line) => line.productId),
                    "Assign all to…",
                  ),
                ),
              ]
            : undefined,
        children: [
          Table(h).children(
            TableBody(h).children(group.lines.map((line) => lineRow(line, group.supplier))),
          ),
        ],
      }).key(group.key);

    return Sheet(h, {
      key: "sheet",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => OrderBuilderMessage.RequestedCloseBuilder(),
        Settled: () => undefined,
      },
      view: (sheet) =>
        h.div(
          SheetPopup(h, sheet, {
            class: "sm:max-w-3xl",
            showCloseButton: false,
            variant: "inset",
            children: [
              SheetHeader(h).children(
                SheetTitle(h, sheet).children("New purchase order"),
                SheetDescription(h, sheet).children(
                  "One draft is created per supplier. Nothing is sent until you send it.",
                ),
              ),
              SheetPanel(h).children(
                h.div
                  .class("flex flex-col gap-4")
                  .children(
                    PurchasingGateNotice(h, gate),
                    productSearch,
                    model.lines.length === 0
                      ? Empty(h).children(
                          EmptyHeader(h).children(
                            EmptyMedia(h, { variant: "icon" }).children(
                              Icon(h, ShoppingBasket01Icon).attr("aria-hidden", "true"),
                            ),
                            EmptyTitle(h).children("No products yet"),
                            EmptyDescription(h).children(
                              "Search above to add products, or select rows on the Restock page and choose Order selected.",
                            ),
                          ),
                        )
                      : loadingLearned
                        ? h.div.attr("aria-busy", "true").class("h-48")
                        : groups.map(groupCard),
                  ),
              ),
              SheetFooter(h)
                .class("sm:justify-between")
                .children(
                  h.p
                    .class("self-center text-sm text-muted-foreground tabular-nums")
                    .children(summary),
                  h.div.class("flex gap-2").children(
                    Button(h, { size: "sm", variant: "ghost" })
                      .on("click", OrderBuilderMessage.RequestedCloseBuilder())
                      .children("Cancel"),
                    Button(h, { size: "sm", loading: model.creating })
                      .attr("aria-keyshortcuts", "Control+Enter")
                      .disabled(!canCreate)
                      .on("click", OrderBuilderMessage.ClickedCreateOrders())
                      .children(
                        orderCount === 0
                          ? "Create orders"
                          : `Create ${formatCount(orderCount, "order")}`,
                      ),
                  ),
                ),
            ],
          }),
        ),
    });
  },
});

const learnedOf = (
  result: AsyncResult.AsyncResult<
    ReadonlyArray<{ productId: ProductId; supplierId: SupplierId }>,
    unknown
  >,
): ReadonlyMap<ProductId, SupplierId> =>
  new Map(
    Option.getOrElse(AsyncResult.value(result), () => []).map(({ productId, supplierId }) => [
      productId,
      supplierId,
    ]),
  );

export const OrderBuilder = OrderBuilderNoDeps.pipe(
  Component.provide([
    SaveOrderDrafts.layer,
    Suppliers.layer,
    SyncActivity.layer,
    ProductsById.layer,
    SearchProductStock.layer,
    LearnedSupplierIds.layer,
    OpenOrderLines.layer,
  ]),
);
