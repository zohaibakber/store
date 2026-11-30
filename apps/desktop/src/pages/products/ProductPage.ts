import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import {
  Add01Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  PackageIcon,
  PencilEdit02Icon,
} from "@hugeicons/core-free-icons";
import { Batch, BatchId, Product, ProductId, productStock } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { DetailLoadError } from "@/components/DetailLoadError";
import { DetailNotFound } from "@/components/DetailNotFound";
import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { PageLoading } from "@/components/Loading";
import {
  PageAction,
  PageContent,
  PageHeader,
  PageHeading,
  PageLayout,
} from "@/components/PageLayout";
import { formatBatchQuantity, formatStock } from "@/components/products/stock";
import { ShortcutButton } from "@/components/ShortcutButton";
import { insightsContextOf } from "@/domain/InsightsContext";
import { replicaTags } from "@/domain/ReplicaTags";
import { titleOf } from "@/domain/RouteMeta";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { expiryDaysLeft, expiryTone } from "@/lib/expiry";
import { EMPTY, formatCount, formatNumber } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { staffAllows } from "@/products/access";
import { failureCopy } from "@/products/failureCopy";
import { MovementsCard } from "@/products/MovementsCard";
import { ProductStockPlan } from "@/products/ProductStockPlan";
import { StockSheet } from "@/products/StockSheet";
import { VisibilitySelect } from "@/products/VisibilitySelect";
import { ProductDetail } from "@/queries/ProductDetail";
import { AppRoute } from "@/routes";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";
import { Kbd } from "@/ui/Kbd";
import { Menu, MenuItem, MenuPopup } from "@/ui/Menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";
import { RecentProductsProvider } from "@/workspace/RecentProductsProvider";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const ProductPageMessage = UiSchema.TaggedEnum({
  ChangedProduct: { product: Schema.Option(Schema.NullOr(Product)) },
  PressedEditKey: {},
  PressedAddStockKey: {},
  ClickedEdit: {},
  ClickedAddStock: {},
  RequestedCloseAddStock: {},
  ClickedEditBatch: { id: BatchId },
  RequestedCloseEditBatch: {},
  SavedAddedStock: {},
  SavedEditedStock: {},
  RequestedOpenActions: {},
  RequestedCloseActions: {},
  PickedAction: { value: Schema.String },
  RequestedCloseDeleteDialog: {},
  ConfirmedDelete: {},
  SucceededDeleteProduct: { name: Schema.String },
  FailedDeleteProduct: { message: Schema.String },
});

export class DeleteProduct extends Command.Service<DeleteProduct>()("products/DeleteProduct", {
  args: { id: ProductId, name: Schema.String },
  success: ProductPageMessage,
  invalidates: () => replicaTags(entityKey("product"), entityKey("batch")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ id, name }) =>
          command((store) => store("DeleteProduct", { id })).pipe(
            Effect.map(() => ProductPageMessage.SucceededDeleteProduct({ name })),
            Effect.catch((failure) =>
              Effect.succeed(
                ProductPageMessage.FailedDeleteProduct({ message: failureCopy(failure) }),
              ),
            ),
          ),
    ),
  );
}

const noop = () => undefined;

const dueDate = (expiresAt: number, now: number) => {
  const daysLeft = expiryDaysLeft(expiresAt, now);
  const date = formatDate(expiresAt);
  if (daysLeft === null) return date;
  return daysLeft <= 0 ? `Expired ${date}` : `${date} · ${formatCount(daysLeft, "day")}`;
};

export const ProductPageNoDeps = Html.component({
  name: "ProductPage",
  props: Schema.Struct({ route: AppRoute.subset(["Product"]) }),
  model: Schema.Struct({
    actionsOpen: Schema.Boolean,
    deleteOpen: Schema.Boolean,
    editingBatch: Schema.NullOr(BatchId),
    today: Schema.DateTimeUtc,
  }),
  message: ProductPageMessage,
  reads: { stockPolicy: StockPolicyProvider, status: WorkspaceStatus },
  queries: {
    product: {
      query: ProductDetail,
      args: ({ props }) => ({ id: props.route.params.productId }),
      onChange: (result) =>
        ProductPageMessage.ChangedProduct({ product: AsyncResult.value(result) }),
    },
  },
}).make({
  init: () => ({
    actionsOpen: false,
    deleteOpen: false,
    editingBatch: null,
    today: DateTime.nowUnsafe(),
  }),
  update: ($, message) => {
    const route = $.props.route;
    const productId = route.params.productId;
    const allowed = staffAllows($.reads.status.staff, "manageStock");
    const patchAddStock = (addStock: true | undefined) =>
      Router.patchSearch(AppRoute, route, { addStock }).pipe(Command.asNoop);
    const goEdit = Router.push(AppRoute, AppRoute.EditProduct({ params: { productId } })).pipe(
      Command.asNoop,
    );
    const product = AsyncResult.isSuccess($.queries.product) ? $.queries.product.value : null;
    return ProductPageMessage.match(message, {
      ChangedProduct: ({ product: loaded }) =>
        Option.match(loaded, {
          onNone: () => $.model,
          onSome: (found) =>
            found === null
              ? $.model
              : $.send(RecentProductsProvider, {
                  _tag: "RequestedRememberRecentProduct",
                  product: {
                    id: found.id,
                    name: found.name,
                    strength: found.strength,
                    categoryName: found.category.name,
                  },
                }),
        }),
      PressedEditKey: () => (allowed ? $.run(goEdit) : $.model),
      PressedAddStockKey: () => (allowed ? $.run(patchAddStock(true)) : $.model),
      ClickedEdit: () => $.run(goEdit),
      ClickedAddStock: () => $.run(patchAddStock(true)),
      RequestedCloseAddStock: () => $.run(patchAddStock(undefined)),
      SavedAddedStock: () => $.run(patchAddStock(undefined)),
      ClickedEditBatch: ({ id }) => $.evolve({ editingBatch: id }),
      RequestedCloseEditBatch: () => $.evolve({ editingBatch: null }),
      SavedEditedStock: () => $.evolve({ editingBatch: null }),
      RequestedOpenActions: () => $.evolve({ actionsOpen: true }),
      RequestedCloseActions: () => $.evolve({ actionsOpen: false }),
      PickedAction: ({ value }) =>
        value === "delete"
          ? $.evolve({ actionsOpen: false, deleteOpen: true })
          : $.evolve({ actionsOpen: false }),
      RequestedCloseDeleteDialog: () => $.evolve({ deleteOpen: false }),
      ConfirmedDelete: () =>
        product === null
          ? $.evolve({ deleteOpen: false })
          : $.evolve({ deleteOpen: false }).run(
              DeleteProduct.make({ id: product.id, name: product.name }),
            ),
      SucceededDeleteProduct: ({ name }) =>
        $.send(
          ToastProvider,
          Toast.success({ id: "product-deleted", title: `${name} deleted` }),
        ).run(Router.push(AppRoute, AppRoute.Products()).pipe(Command.asNoop)),
      FailedDeleteProduct: ({ message }) =>
        $.send(ToastProvider, Toast.error({ id: "product-delete-failed", title: message })),
    });
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "e", message: ProductPageMessage.PressedEditKey() },
      { key: "a", message: ProductPageMessage.PressedAddStockKey() },
    ]),
  ],
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.product) && queries.product.value !== null
        ? queries.product.value.name
        : titleOf(AppRoute.Product({ params: { productId: ProductId.make("") } })),
    ),
  ],
  view: (h, model) => {
    const result = h.queries.product;
    if (AsyncResult.isFailure(result)) {
      return DetailLoadError(h, { error: result.cause, subject: "product" });
    }
    if (!AsyncResult.isSuccess(result)) return PageLoading(h);
    const product = result.value;
    if (product === null) {
      return DetailNotFound(h, {
        title: "Product not found",
        children: [
          Button(h, {
            element: h.a.attr("href", AppRoute.print(AppRoute.Products())),
            size: "sm",
            variant: "outline",
          }).children("Back to products"),
        ],
      });
    }

    const canManage = staffAllows(h.reads.status.staff, "manageStock");
    const context = insightsContextOf(h.reads.stockPolicy);
    const tracksPacks = product.category.tracksPacks;
    const now = DateTime.toEpochMillis(model.today);
    const muted = () => h.span.class("text-muted-foreground").children(EMPTY);
    const text = (value: string | null) => (value ? value : muted());
    const price = (value: number | null) => (value === null ? muted() : formatPrice(value));
    const hasStock = product.batches.some(
      (batch) => batch.packQuantity > 0 || batch.unitQuantity > 0,
    );
    const stock = formatStock(productStock(product), product.unitsPerPack, tracksPacks);
    const summary = [
      product.category.name,
      product.strength,
      product.composition,
      `Updated ${formatDate(product.updatedAt)}`,
    ]
      .filter((part): part is string => Boolean(part))
      .join(" · ");
    const addStockOpen = h.props.route.search.addStock === true;
    const editing: Batch | null =
      product.batches.find((batch) => batch.id === model.editingBatch) ?? null;

    const groups = [
      {
        title: "Stock",
        details: [
          { label: "On hand", value: stock },
          ...(tracksPacks
            ? [{ label: "Units per pack", value: formatNumber(product.unitsPerPack) }]
            : []),
          { label: "Aisle", value: text(product.aisle) },
        ],
      },
      {
        title: "Pricing",
        details: [
          ...(tracksPacks
            ? [
                { label: "Retail price", value: price(product.retailPrice) },
                { label: "Unit price", value: price(product.unitPrice) },
              ]
            : [{ label: "Retail price", value: price(product.unitPrice) }]),
          ...(canManage ? [{ label: "Purchase price", value: price(product.purchasePrice) }] : []),
        ],
      },
      {
        title: "Product",
        details: [
          { label: "Category", value: product.category.name },
          { label: "Composition", value: text(product.composition) },
          { label: "Strength", value: text(product.strength) },
        ],
      },
    ];

    const detailsCard = FrameCard(h, {
      title: "Details",
      action: canManage
        ? [VisibilitySelect(h, { key: "visibility", props: { product } })]
        : undefined,
      children: [
        h.div
          .class("grid gap-x-12 gap-y-5 text-sm md:grid-cols-3 xl:grid-cols-[repeat(3,20rem)]")
          .children(
            groups.map((group) =>
              h.section
                .key(group.title)
                .class("flex min-w-0 flex-col gap-2")
                .children(
                  h.h3.class("border-b pb-1.5 text-xs font-medium").children(group.title),
                  h.dl
                    .class("flex flex-col gap-1.5")
                    .children(
                      group.details.map((detail) =>
                        h.div
                          .key(detail.label)
                          .class("flex min-w-0 items-baseline justify-between gap-4")
                          .children(
                            h.dt.class("shrink-0 text-muted-foreground").children(detail.label),
                            h.dd
                              .class("min-w-0 truncate text-end tabular-nums")
                              .children(detail.value),
                          ),
                      ),
                    ),
                ),
            ),
          ),
      ],
    });

    const endHead = (label: string) =>
      TableHead(h).children(h.div.class("text-end").children(label));

    const batchRow = (batch: Batch) => {
      const empty = batch.packQuantity + batch.unitQuantity === 0;
      return TableRow(h)
        .key(batch.id)
        .children(
          tracksPacks &&
            TableCell(h).children(
              h.span
                .attr("title", batch.batchNumber ?? undefined)
                .class("block max-w-56 truncate font-medium")
                .children(batch.batchNumber ?? muted()),
            ),
          TableCell(h).children(
            batch.expiresAt === null
              ? muted()
              : h.span
                  .class(
                    expiryTone(batch.expiresAt, now) === "text-muted-foreground"
                      ? undefined
                      : expiryTone(batch.expiresAt, now),
                  )
                  .children(dueDate(batch.expiresAt, now)),
          ),
          TableCell(h).children(
            h.div
              .class("text-end tabular-nums", empty && "text-muted-foreground")
              .children(formatBatchQuantity(batch.packQuantity, batch.unitQuantity, tracksPacks)),
          ),
          TableCell(h).children(
            h.div
              .class("text-end text-muted-foreground tabular-nums")
              .children(formatDate(batch.createdAt)),
          ),
          canManage &&
            TableCell(h).children(
              h.div.class("flex justify-end").children(
                Button(h, { size: "icon-sm", variant: "ghost" })
                  .attr("aria-label", tracksPacks ? "Edit batch" : "Edit stock")
                  .on("click", ProductPageMessage.ClickedEditBatch({ id: batch.id }))
                  .children(Icon(h, PencilEdit02Icon).attr("aria-hidden", "true")),
              ),
            ),
        );
    };

    const batchesCard = FrameCard(h, {
      title: "Stock batches",
      description: `${stock} on hand · ${formatCount(product.batches.length, "batch", "batches")}`,
      table: product.batches.length > 0,
      children:
        product.batches.length === 0
          ? [
              Empty(h).children(
                EmptyHeader(h).children(
                  EmptyMedia(h, { variant: "icon" }).children(
                    Icon(h, PackageIcon).attr("aria-hidden", "true"),
                  ),
                  EmptyTitle(h).children("Nothing in stock yet"),
                  EmptyDescription(h).children(
                    canManage ? ["Press ", Kbd(h).children("A"), " to add stock. "] : [],
                    "Sales draw from the earliest expiry first.",
                  ),
                ),
              ),
            ]
          : [
              Table(h).children(
                TableHeader(h).children(
                  TableRow(h).children(
                    tracksPacks && TableHead(h).children("Batch"),
                    TableHead(h).children("Expiry"),
                    endHead("Quantity"),
                    endHead("Added"),
                    canManage && TableHead(h).children(h.span.class("sr-only").children("Actions")),
                  ),
                ),
                TableBody(h).children(product.batches.map(batchRow)),
              ),
            ],
    });

    const actions = Menu(h, {
      key: "actions",
      props: {
        open: model.actionsOpen,
        align: "end",
        items: [{ value: "delete", label: "Delete product" }],
      },
      onEmit: {
        RequestedOpen: () => ProductPageMessage.RequestedOpenActions(),
        RequestedClose: () => ProductPageMessage.RequestedCloseActions(),
        Picked: ({ value }) => ProductPageMessage.PickedAction({ value }),
        Highlighted: noop,
        RequestedQuery: noop,
        Settled: noop,
      },
      view: (menu) =>
        h.div(
          menu
            .trigger({
              element: Button(h, { size: "icon-sm", variant: "ghost" }).attr(
                "aria-label",
                "More actions",
              ),
            })
            .children(Icon(h, MoreHorizontalIcon).attr("aria-hidden", "true")),
          MenuPopup(h, menu, {
            children: [
              MenuItem(h, menu, { value: "delete", variant: "destructive" }).children(
                Icon(h, Delete02Icon).attr("aria-hidden", "true"),
                "Delete product",
              ),
            ],
          }),
        ),
    });

    return PageLayout(h).children(
      PageHeader(h).children(
        h.div
          .class("flex min-w-0 flex-col gap-1")
          .children(
            PageHeading(h).attr("title", product.name).children(product.name),
            h.p
              .attr("title", summary)
              .class("truncate text-sm text-muted-foreground")
              .children(summary),
          ),
        canManage &&
          PageAction(h).children(
            ShortcutButton(h, {
              key: "edit",
              label: "Edit product",
              shortcut: "E",
              variant: "outline",
              onClick: ProductPageMessage.ClickedEdit(),
              children: [Icon(h, PencilEdit02Icon).attr("aria-hidden", "true"), "Edit"],
            }),
            ShortcutButton(h, {
              key: "add-stock",
              label: "Add stock",
              shortcut: "A",
              onClick: ProductPageMessage.ClickedAddStock(),
              children: [Icon(h, Add01Icon).attr("aria-hidden", "true"), "Add stock"],
            }),
            actions,
          ),
      ),
      AlertDialog(h, {
        key: "delete-product",
        props: { open: model.deleteOpen },
        onEmit: {
          RequestedOpen: noop,
          RequestedClose: () => ProductPageMessage.RequestedCloseDeleteDialog(),
          Settled: noop,
        },
        view: (dialog) =>
          h.div(
            AlertDialogPopup(h, dialog, {
              children: [
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, dialog).children("Delete product?"),
                  AlertDialogDescription(h, dialog).children(
                    hasStock
                      ? `Sell or adjust remaining stock for ${product.name} before deleting it.`
                      : `Delete ${product.name} from the catalog?`,
                  ),
                ),
                AlertDialogFooter(h).children(
                  Button(h, { element: dialog.close(h.button), variant: "ghost" }).children(
                    "Cancel",
                  ),
                  Button(h, { variant: "destructive" })
                    .on("click", ProductPageMessage.ConfirmedDelete())
                    .children("Delete"),
                ),
              ],
            }),
          ),
      }),
      canManage &&
        addStockOpen &&
        StockSheet(h, {
          key: "add-stock-sheet",
          props: { productId: product.id, tracksPacks, batch: null, today: model.today },
          onEmit: {
            RequestedClose: () => ProductPageMessage.RequestedCloseAddStock(),
            Saved: () => ProductPageMessage.SavedAddedStock(),
          },
        }),
      canManage &&
        editing !== null &&
        StockSheet(h, {
          key: `edit-${editing.id}`,
          props: { productId: product.id, tracksPacks, batch: editing, today: model.today },
          onEmit: {
            RequestedClose: () => ProductPageMessage.RequestedCloseEditBatch(),
            Saved: () => ProductPageMessage.SavedEditedStock(),
          },
        }),
      PageContent(h).children(
        detailsCard,
        h.div.class("grid grid-cols-1 items-start gap-4 xl:grid-cols-2").children(
          h.div.class("flex min-w-0 flex-col gap-4").children(
            batchesCard,
            canManage &&
              ProductStockPlan(h, {
                key: "plan",
                props: { productId: product.id, context },
              }),
          ),
          MovementsCard(h, { key: "movements", props: { product } }),
        ),
      ),
    );
  },
});

export const ProductPage = ProductPageNoDeps.pipe(
  Component.provide([ProductDetail.layer, DeleteProduct.layer]),
);
