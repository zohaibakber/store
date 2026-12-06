import {
  CreateInvoiceInput,
  formatInvoiceNumber,
  InvoiceId,
  ProductId,
  type Product,
  productStock,
} from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Component, Mount, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { FrameCard } from "@/components/FrameCard";
import { PageLayout } from "@/components/PageLayout";
import { RecentProduct, recentProductOf } from "@/domain/RecentProduct";
import { replicaTags } from "@/domain/ReplicaTags";
import { SaleDraftChange } from "@/domain/SaleDraftChange";
import { failureSurface } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { ParkedElsewhere } from "@/invoices/ParkedElsewhere";
import { ProductPicker } from "@/invoices/ProductPicker";
import { SaleCheckoutBar, SaleSummary, WatchSummaryEnd } from "@/invoices/SaleCheckout";
import { SaleDraftTabs } from "@/invoices/SaleDraftTabs";
import { MissingSaleLineRow, SaleLineRow } from "@/invoices/SaleLineRow";
import { SALE_ISSUED_TOAST_PREFIX, saleOf } from "@/invoices/SaleState";
import { formatCount } from "@/lib/format";
import { saleDraftShortcut, type ShortcutFocus } from "@/lib/sale-draft-shortcut";
import { isBlankDraft } from "@/lib/sale-drafts";
import { IssuedInvoices } from "@/queries/IssuedInvoices";
import { ProductDetail } from "@/queries/ProductDetail";
import { ProductsById } from "@/queries/ProductsById";
import { PrintReceipt } from "@/receipts/PrintReceipt";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ReceiptFormatProvider } from "@/workspace/ReceiptFormatProvider";
import {
  RecentProductsProvider,
  RecentProductsProviderMessage,
} from "@/workspace/RecentProductsProvider";
import { SaleDraftsProvider, SaleDraftsProviderMessage } from "@/workspace/SaleDraftsProvider";

const PrintJob = Schema.Struct({
  invoiceId: InvoiceId,
  paper: Schema.Literals(["a4", "thermal"]),
  thenView: Schema.Boolean,
});

type SaleScreenMessage = typeof SaleScreenMessage.Type;

const SaleScreenMessage = UiSchema.TaggedEnum({
  ChangedSaleLine: { change: SaleDraftChange },
  RemovedSaleLine: { key: Schema.Int },
  RequestedFocusSaleSearch: {},
  PickedProduct: { recent: RecentProduct, quantity: Schema.Number },
  ClickedRecentProduct: { recent: RecentProduct },
  UpdatedCustomerName: { value: Schema.String },
  UpdatedBulkDiscount: { value: Schema.NullOr(Schema.Number) },
  ClickedDraftTab: { id: InvoiceId },
  ClickedHoldSale: {},
  RequestedDiscardSale: { id: InvoiceId },
  ConfirmedDiscardSale: {},
  ClosedDiscardDialog: {},
  PressedCompleteChord: {},
  ClickedCompleteSale: {},
  PressedJumpKey: { index: Schema.Int },
  PressedCycleKey: { step: Schema.Literals([1, -1]) },
  PressedDiscardKey: {},
  SucceededIssueInvoice: { invoiceId: InvoiceId, invoiceNumber: Schema.Number },
  FailedIssueInvoice: { message: Schema.String },
  ChangedIssuedInvoices: {
    recorded: Schema.Array(Schema.Struct({ id: InvoiceId, invoiceNumber: Schema.Number })),
  },
  ChangedAddedProduct: { result: Schema.Option(Schema.NullOr(RecentProduct)) },
  ChangedSummaryVisibility: { visible: Schema.Boolean },
  FinishedPrintReceipt: {},
});

class IssueInvoice extends Command.Service<IssueInvoice>()("invoices/IssueInvoice", {
  args: { invoiceId: InvoiceId, input: CreateInvoiceInput },
  success: SaleScreenMessage,
  invalidates: () =>
    replicaTags(
      entityKey("invoice"),
      entityKey("invoiceItem"),
      entityKey("product"),
      entityKey("batch"),
      entityKey("stockMovement"),
    ),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const inventory = yield* InventoryWorkspace;
      return ({ input, invoiceId }) =>
        inventory
          .command((store) => store("IssueInvoice", { input, invoiceId }))
          .pipe(
            Effect.match({
              onSuccess: ({ result }) =>
                SaleScreenMessage.SucceededIssueInvoice({
                  invoiceId: result.invoiceId,
                  invoiceNumber: result.invoiceNumber,
                }),
              onFailure: (failure) =>
                SaleScreenMessage.FailedIssueInvoice({ message: failureSurface(failure).message }),
            }),
          );
    }),
  );
}

const codeOf = (key: string) =>
  /^\d$/.test(key) ? `Digit${key}` : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;

const focusOf = (event: {
  readonly editable: boolean;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
}): ShortcutFocus =>
  !event.editable
    ? "page"
    : event.selectionStart === 0 && event.selectionEnd === 0
      ? "emptyField"
      : "field";

const keyMessage = (event: Html.KeyPayload & { readonly defaultPrevented: boolean }) => {
  if (event.defaultPrevented) return undefined;
  if ((event.ctrl || event.meta) && event.key === "Enter") {
    return SaleScreenMessage.PressedCompleteChord();
  }
  const shortcut = saleDraftShortcut(
    {
      altKey: event.alt,
      code: codeOf(event.key),
      ctrlKey: event.ctrl,
      key: event.key,
      metaKey: event.meta,
      shiftKey: event.shift,
    },
    focusOf(event),
  );
  if (shortcut === null) return undefined;
  switch (shortcut._tag) {
    case "Jump":
      return SaleScreenMessage.PressedJumpKey({ index: shortcut.index });
    case "Cycle":
      return SaleScreenMessage.PressedCycleKey({ step: shortcut.step });
    case "Discard":
      return SaleScreenMessage.PressedDiscardKey();
  }
};

const noop = () => undefined;

class FocusSaleLine extends Command.Service<FocusSaleLine>()("invoices/FocusSaleLine", {
  args: { key: Schema.Int },
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(({ key }) => {
      return Effect.sync(() =>
        document.querySelector<HTMLElement>(`[data-sale-line-key="${key}"]`)?.focus(),
      );
    }),
  );
}

export const SaleScreenNoDeps = Html.component({
  name: "SaleScreen",
  props: Schema.Struct({
    route: AppRoute.subset(["NewInvoice"]),
    productIds: Schema.Array(ProductId),
    draftIds: Schema.Array(InvoiceId),
    recentIds: Schema.Array(ProductId),
  }),
  model: Schema.Struct({
    discarding: Schema.NullOr(InvoiceId),
    completing: Schema.NullOr(InvoiceId),
    summaryVisible: Schema.Boolean,
    printing: Schema.NullOr(PrintJob),
  }),
  message: SaleScreenMessage,
  queries: {
    products: { query: ProductsById, args: ({ props }) => ({ ids: props.productIds }) },
    recentStock: {
      query: ProductsById,
      args: ({ props }) => (props.recentIds.length === 0 ? undefined : { ids: props.recentIds }),
    },
    added: {
      query: ProductDetail,
      args: ({ props }) =>
        props.route.search.add === undefined ? undefined : { id: props.route.search.add },
      onChange: (result) =>
        SaleScreenMessage.ChangedAddedProduct({
          result: Option.map(AsyncResult.value(result), (product) =>
            product === null ? null : recentProductOf(product),
          ),
        }),
    },
    issued: {
      query: IssuedInvoices,
      args: ({ props }) => ({ ids: props.draftIds }),
      onChange: (result) =>
        SaleScreenMessage.ChangedIssuedInvoices({
          recorded: Option.getOrElse(AsyncResult.value(result), () => []).map((invoice) => ({
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
          })),
        }),
    },
  },
  reads: {
    drafts: SaleDraftsProvider,
    format: ReceiptFormatProvider,
    recents: RecentProductsProvider,
  },
  restore: false,
}).make({
  init: () => ({ discarding: null, completing: null, summaryVisible: true, printing: null }),
  update: ($, message) => {
    const drafts = $.reads.drafts.drafts;
    const change = (next: SaleDraftChange) =>
      SaleDraftsProviderMessage.RequestedChangeSaleDrafts({ change: next });
    const focusSearch = SaleDraftsProviderMessage.RequestedFocusSaleSearch();
    const activate = (next: SaleDraftChange) =>
      $.send(SaleDraftsProvider, change(next)).send(SaleDraftsProvider, focusSearch);
    const addProduct = (id: InvoiceId, recent: RecentProduct, quantity: number) =>
      $.send(
        SaleDraftsProvider,
        change(SaleDraftChange.AddProduct({ id, productId: recent.id, quantity })),
      ).send(
        RecentProductsProvider,
        RecentProductsProviderMessage.RequestedRememberRecentProduct({ product: recent }),
      );
    const complete = () => {
      if (drafts === null || $.model.completing !== null) return $.model;
      const sale = saleOf(drafts, $.queries.products);
      if (!sale.canSubmit || sale.items === null) return $.model;
      return $.evolve({ completing: sale.draft.id }).run(
        IssueInvoice.make({
          invoiceId: sale.draft.id,
          input: { customerName: sale.draft.customerName.trim() || null, items: sale.items },
        }),
      );
    };
    const requestDiscard = (id: InvoiceId) => {
      const target = drafts?.drafts.find((open) => open.id === id);
      if (target === undefined || $.model.completing === id) return $.model;
      return isBlankDraft(target)
        ? $.send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedDiscardSaleDraft({ id }))
        : $.evolve({ discarding: id });
    };
    return SaleScreenMessage.match(message, {
      ChangedSaleLine: ({ change: next }) => $.send(SaleDraftsProvider, change(next)),
      RequestedFocusSaleSearch: () => $.send(SaleDraftsProvider, focusSearch),
      RemovedSaleLine: ({ key }) => {
        const removed = $.send(SaleDraftsProvider, change(SaleDraftChange.RemoveLine({ key })));
        const lines = drafts === null ? [] : saleOf(drafts, $.queries.products).lines;
        const at = lines.findIndex((line) => line.key === key);
        const neighbour = lines[at + 1] ?? lines[at - 1];
        return neighbour === undefined || at === -1
          ? removed.send(SaleDraftsProvider, focusSearch)
          : removed.run(FocusSaleLine.make({ key: neighbour.key }));
      },
      PickedProduct: ({ quantity, recent }) =>
        drafts === null ? $.model : addProduct(drafts.activeId, recent, quantity),
      ClickedRecentProduct: ({ recent }) =>
        drafts === null ? $.model : addProduct(drafts.activeId, recent, 1),
      UpdatedCustomerName: ({ value }) =>
        drafts === null
          ? $.model
          : $.send(
              SaleDraftsProvider,
              change(SaleDraftChange.SetCustomer({ id: drafts.activeId, customerName: value })),
            ),
      UpdatedBulkDiscount: ({ value }) =>
        drafts === null
          ? $.model
          : $.send(
              SaleDraftsProvider,
              change(SaleDraftChange.SetDiscount({ id: drafts.activeId, bulkDiscount: value })),
            ),
      ClickedDraftTab: ({ id }) => activate(SaleDraftChange.ActivateDraft({ id })),
      ClickedHoldSale: () =>
        $.send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedOpenSaleDraft()),
      RequestedDiscardSale: ({ id }) => requestDiscard(id),
      PressedDiscardKey: () => (drafts === null ? $.model : requestDiscard(drafts.activeId)),
      ConfirmedDiscardSale: () =>
        $.model.discarding === null
          ? $.model
          : $.evolve({ discarding: null }).send(
              SaleDraftsProvider,
              SaleDraftsProviderMessage.RequestedDiscardSaleDraft({ id: $.model.discarding }),
            ),
      ClosedDiscardDialog: () =>
        $.evolve({ discarding: null }).send(SaleDraftsProvider, focusSearch),
      PressedCompleteChord: complete,
      ClickedCompleteSale: complete,
      PressedJumpKey: ({ index }) => activate(SaleDraftChange.ActivateDraftAt({ index })),
      PressedCycleKey: ({ step }) => activate(SaleDraftChange.CycleDraft({ step })),
      SucceededIssueInvoice: ({ invoiceId, invoiceNumber }) => {
        const stays =
          drafts !== null &&
          drafts.drafts.some((open) => open.id !== invoiceId && !isBlankDraft(open));
        const view = Router.push(AppRoute, AppRoute.Invoice({ params: { invoiceId } })).pipe(
          Command.asNoop,
        );
        const print = $.reads.format.printAfterSale;
        const closed = $.evolve({
          completing: null,
          printing: print ? { invoiceId, paper: $.reads.format.paper, thenView: !stays } : null,
        })
          .send(
            SaleDraftsProvider,
            SaleDraftsProviderMessage.RequestedDiscardSaleDraft({ id: invoiceId }),
          )
          .send(
            ToastProvider,
            Toast.success({
              id: `${SALE_ISSUED_TOAST_PREFIX}${invoiceId}`,
              title: `Invoice #${formatInvoiceNumber(invoiceNumber)} created`,
            }),
          );
        return stays || print ? closed : closed.run(view);
      },
      FinishedPrintReceipt: () => {
        const job = $.model.printing;
        const next = $.evolve({ printing: null });
        return job?.thenView
          ? next.run(
              Router.push(
                AppRoute,
                AppRoute.Invoice({ params: { invoiceId: job.invoiceId } }),
              ).pipe(Command.asNoop),
            )
          : next;
      },
      FailedIssueInvoice: ({ message: title }) =>
        $.evolve({ completing: null }).send(
          ToastProvider,
          Toast.error({ id: "sale-failed", title }),
        ),
      ChangedIssuedInvoices: ({ recorded }) => {
        const drops = recorded.filter(
          ({ id }) =>
            id !== $.model.completing && drafts?.drafts.some((open) => open.id === id) === true,
        );
        const [first, ...rest] = drops;
        return first === undefined
          ? $.model
          : rest.reduce(
              (step, drop) =>
                step.send(
                  SaleDraftsProvider,
                  SaleDraftsProviderMessage.RequestedDropRecordedSaleDraft({
                    id: drop.id,
                    invoiceNumber: drop.invoiceNumber,
                  }),
                ),
              $.send(
                SaleDraftsProvider,
                SaleDraftsProviderMessage.RequestedDropRecordedSaleDraft({
                  id: first.id,
                  invoiceNumber: first.invoiceNumber,
                }),
              ),
            );
      },
      ChangedAddedProduct: ({ result }) =>
        Option.match(result, {
          onNone: () => $.model,
          onSome: (recent) => {
            const cleared = Router.patchSearch(
              AppRoute,
              $.props.route,
              { add: undefined },
              {
                history: "replace",
              },
            ).pipe(Command.asNoop);
            return recent === null
              ? $.send(
                  ToastProvider,
                  Toast.error({
                    id: "sale-add-missing",
                    title: "That product is no longer available.",
                  }),
                ).run(cleared)
              : drafts === null
                ? $.run(cleared)
                : addProduct(drafts.activeId, recent, 1).run(cleared);
          },
        }),
      ChangedSummaryVisibility: ({ visible }) => $.evolve({ summaryVisible: visible }),
    });
  },
  subscriptions: () => [
    HtmlSubscription.onDocument("keydown", keyMessage, { preventDefault: true }),
  ],
  view: (h, model) => {
    const drafts = h.reads.drafts.drafts;
    if (drafts === null) return h.div;
    const sale = saleOf(drafts, h.queries.products);
    const { draft } = sale;
    const started = draft.lines.length > 0 || Str.hasNonWhitespace(draft.customerName);
    const recentProducts = new Map<string, Product>(
      Option.getOrElse(
        AsyncResult.value(h.queries.recentStock),
        (): ReadonlyArray<Product> => [],
      ).map((product) => [product.id, product]),
    );
    const discarding = sale.tabs.find((tab) => tab.id === model.discarding) ?? null;
    const completing = model.completing === draft.id;
    const complete = SaleScreenMessage.ClickedCompleteSale();
    return PageLayout(h).children(
      SaleDraftTabs(h, {
        tabs: sale.tabs,
        activeId: draft.id,
        started,
        canOpenDraft: sale.canOpenDraft,
        parked: h.reads.drafts.parked.length > 0 ? [ParkedElsewhere(h, { key: "parked" })] : [],
        onActivate: (id) => SaleScreenMessage.ClickedDraftTab({ id }),
        onDiscard: (id) => SaleScreenMessage.RequestedDiscardSale({ id }),
        onHold: SaleScreenMessage.ClickedHoldSale(),
      }),
      h.div.class("grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]").children(
        h.div.class("flex min-w-0 flex-col gap-3").children(
          ProductPicker(h, {
            key: "picker",
            onEmit: {
              Picked: ({ quantity, recent }) =>
                SaleScreenMessage.PickedProduct({ quantity, recent }),
            },
          }),
          FrameCard(h, {
            table: true,
            title: "Items",
            description:
              sale.lines.length > 0
                ? `${formatCount(sale.lines.length, "line")} · ${formatCount(sale.unitCount, "unit")}`
                : undefined,
            children: [
              Table(h)
                .class("table-fixed")
                .children(
                  TableHeader(h).children(
                    TableRow(h).children(
                      TableHead(h)
                        .class("h-8 w-8")
                        .children(h.span.class("block text-end").children("#")),
                      TableHead(h).class("h-8").children("Product"),
                      TableHead(h).class("h-8 w-24 xl:w-28 2xl:w-32").children("Batch"),
                      TableHead(h).class("h-8 w-36").children("Qty"),
                      TableHead(h)
                        .class("h-8 w-20 xl:w-28 2xl:w-36")
                        .children(h.span.class("block text-end").children("Price")),
                      TableHead(h)
                        .class("h-8 w-24 2xl:w-28")
                        .children(h.span.class("block text-end").children("Total")),
                      TableHead(h)
                        .class("h-8 w-12")
                        .children(h.span.class("sr-only").children("Remove")),
                    ),
                  ),
                  TableBody(h).children(
                    sale.lines.length === 0
                      ? TableRow(h).children(
                          TableCell(h)
                            .attr("colspan", "7")
                            .class("whitespace-normal")
                            .children(RecentQuickAdd(h, h.reads.recents, recentProducts)),
                        )
                      : sale.lines.map((line, index) =>
                          line.kind === "ready"
                            ? SaleLineRow(h, {
                                key: String(line.key),
                                props: { line, error: sale.errors[index] ?? null, index },
                                onEmit: {
                                  Changed: ({ change }) =>
                                    SaleScreenMessage.ChangedSaleLine({ change }),
                                  Removed: ({ key }) => SaleScreenMessage.RemovedSaleLine({ key }),
                                  RequestedFocusSearch: () =>
                                    SaleScreenMessage.RequestedFocusSaleSearch(),
                                },
                              })
                            : MissingSaleLineRow(h, {
                                index,
                                line,
                                onRemove: SaleScreenMessage.RemovedSaleLine({ key: line.key }),
                              }),
                        ),
                  ),
                ),
            ],
          }),
        ),
        h.div.class("xl:sticky xl:top-4").children(
          SaleSummary(h, {
            lineCount: sale.lines.length,
            unitCount: sale.unitCount,
            subtotal: sale.subtotal,
            discountTotal: sale.discountTotal,
            total: sale.total,
            customerName: draft.customerName,
            bulkDiscount: draft.bulkDiscount,
            validBulkDiscount: sale.validBulkDiscount,
            canSubmit: sale.canSubmit,
            completing,
            onCustomer: (value) => SaleScreenMessage.UpdatedCustomerName({ value }),
            onDiscount: (value) => SaleScreenMessage.UpdatedBulkDiscount({ value }),
            onComplete: complete,
          }),
          h.div.onMount(
            WatchSummaryEnd().pipe(
              Mount.map((visible) => SaleScreenMessage.ChangedSummaryVisibility({ visible })),
            ),
          ),
        ),
      ),
      !model.summaryVisible &&
        sale.lines.length > 0 &&
        SaleCheckoutBar(h, {
          total: sale.total,
          canSubmit: sale.canSubmit,
          completing,
          onComplete: complete,
        }),
      AlertDialog(h, {
        key: "discard",
        props: { open: discarding !== null },
        onEmit: {
          RequestedOpen: noop,
          RequestedClose: () => SaleScreenMessage.ClosedDiscardDialog(),
          Settled: noop,
        },
        view: (dialog) =>
          h.div(
            AlertDialogPopup(h, dialog, {
              children: [
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, dialog).children("Discard this sale?"),
                  AlertDialogDescription(h, dialog).children(
                    discarding === null
                      ? ""
                      : discarding.lineCount > 0
                        ? `${discarding.label} has ${formatCount(discarding.lineCount, "line")} worth ${formatPrice(discarding.total)}. It will not be saved.`
                        : `${discarding.label} has no items yet. It will not be saved.`,
                  ),
                ),
                AlertDialogFooter(h).children(
                  dialog
                    .initialFocus(Button(h, { element: dialog.close(h.button), variant: "ghost" }))
                    .children("Cancel"),
                  Button(h, { variant: "destructive" })
                    .on("click", SaleScreenMessage.ConfirmedDiscardSale())
                    .children("Discard"),
                ),
              ],
            }),
          ),
      }),
      model.printing !== null &&
        PrintReceipt(h, {
          key: "print",
          props: {
            invoiceId: model.printing.invoiceId,
            paper: model.printing.paper,
            output: "printer",
          },
          onEmit: { Finished: () => SaleScreenMessage.FinishedPrintReceipt() },
        }),
    );
  },
});

const CHIP =
  "inline-flex h-8 max-w-64 items-center gap-1.5 rounded-md border bg-background px-2.5 text-sm outline-none";

const RecentQuickAdd = (
  h: Html.H<SaleScreenMessage>,
  recents: ReadonlyArray<RecentProduct>,
  stock: ReadonlyMap<string, Product>,
) => {
  if (recents.length === 0) {
    return h.p
      .class("py-6 text-center text-muted-foreground")
      .children("No items yet. Search above and press Enter to add.");
  }
  return h.div.class("flex flex-col gap-2 py-3").children(
    h.p.class("text-xs text-muted-foreground").children("No items yet. Add a recent product:"),
    h.ul
      .attr("aria-label", "Recent products")
      .class("flex flex-wrap gap-1.5")
      .children(
        recents.map((recent) => {
          const product = stock.get(recent.id);
          const label = [
            h.span.class("truncate").children(recent.name),
            recent.strength !== null &&
              h.span.class("shrink-0 text-muted-foreground").children(recent.strength),
          ];
          if (product !== undefined && productStock(product) <= 0) {
            return h.li.key(recent.id).children(
              h.span
                .attr("aria-disabled", "true")
                .class(CHIP, "opacity-64")
                .children(
                  label,
                  h.span
                    .class("shrink-0 text-xs text-muted-foreground")
                    .children(product.batches.length === 0 ? "Not stocked" : "Out of stock"),
                ),
            );
          }
          return h.li
            .key(recent.id)
            .children(
              h.button
                .attr("type", "button")
                .class(CHIP, "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring")
                .on("click", SaleScreenMessage.ClickedRecentProduct({ recent }))
                .children(label),
            );
        }),
      ),
  );
};

export const SaleScreen = SaleScreenNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      ProductsById.layer,
      ProductDetail.layer,
      IssuedInvoices.layer,
      IssueInvoice.layer,
      FocusSaleLine.layer,
    ),
  ),
);
