import { Add01Icon, Search01Icon, ShoppingBasket01Icon } from "@hugeicons/core-free-icons";
import { PurchaseOrder, PurchaseOrderId, type Supplier } from "@store/contracts";
import { PURCHASE_ORDER_TABS, type PurchaseOrderTab } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { nextSort, type DataTableColumn, type SortState } from "@/components/DataTable";
import { DetailLoadError } from "@/components/DetailLoadError";
import { Icon } from "@/components/Icon";
import { ListView } from "@/components/ListView";
import { PageHeading, PageLayout, PageHeader } from "@/components/PageLayout";
import { ToneLabel } from "@/components/StatusBadge";
import { titleOf } from "@/domain/RouteMeta";
import { EMPTY, formatNumber } from "@/lib/format";
import { formatDateTime, formatInvoiceTime } from "@/lib/format-date";
import { DEFAULT_PURCHASE_ORDER_TAB, purchaseOrderList } from "@/purchases/order-list";
import { OrderBuilder } from "@/purchases/OrderBuilder";
import {
  formatOrderNumber,
  orderProgress,
  orderUnits,
  PROGRESS_META,
  supplierIdsMatching,
  supplierNamesOf,
  UNKNOWN_SUPPLIER,
} from "@/purchases/presentation";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { PurchaseOrderCount } from "@/queries/PurchaseOrderCount";
import { PurchaseOrderPage } from "@/queries/PurchaseOrderPage";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { ClockProvider } from "@/shell/ClockProvider";
import { PrefetchHref } from "@/shell/PrefetchRoute";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";
import { Tabs } from "@/ui/Tabs";

const PurchaseOrderTabSchema = Schema.Literals(PURCHASE_ORDER_TABS);
const isPurchaseOrderTab = Schema.is(PurchaseOrderTabSchema);

const PurchasesPageMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { text: Schema.String },
  SelectedTab: { tab: PurchaseOrderTabSchema },
  ClickedSortColumn: { key: Schema.String },
  ClickedPreviousPage: {},
  ClickedNextPage: {},
  ClickedOrder: { id: PurchaseOrderId },
  HoveredOrder: { id: PurchaseOrderId },
  ClickedNewOrder: {},
  RequestedCloseBuilder: {},
  CreatedOrders: { orderIds: Schema.Array(PurchaseOrderId) },
});

const TAB_LABEL = {
  open: "Open",
  drafts: "Drafts",
  closed: "Closed",
} as const;

const TAB_EMPTY = {
  open: {
    title: "No open orders",
    description: "Orders you have sent to a supplier stay here until you close them.",
  },
  drafts: {
    title: "No draft orders",
    description: "Start an order here, or select products on the Restock page.",
  },
  closed: {
    title: "No closed orders",
    description: "Closed and cancelled orders are kept here.",
  },
} as const;

type OrderRow = PurchaseOrder & { readonly supplierName: string };

const tabFilter = (tab: PurchaseOrderTab) => ({ filters: { tab } });

const orderFiltersOf = (
  search: { readonly q?: string | undefined; readonly tab?: PurchaseOrderTab | undefined },
  suppliers: ReadonlyArray<Pick<Supplier, "id" | "name">>,
) => {
  const tab = search.tab ?? DEFAULT_PURCHASE_ORDER_TAB;
  const supplierIds = supplierIdsMatching(suppliers, search.q);
  return supplierIds === undefined ? { tab } : { tab, supplierIds };
};

const orderUrl = (id: PurchaseOrderId) =>
  AppRoute.print(AppRoute.Purchase({ params: { orderId: id }, search: {} }));

export const PurchasesPage = Html.component({
  name: "PurchasesPage",
  props: Schema.Struct({ route: AppRoute.subset(["Purchases"]) }),
  model: Schema.Struct({}),
  message: PurchasesPageMessage,
  reads: { session: SessionProvider, clock: ClockProvider },
  queries: {
    suppliers: { query: Suppliers, restore: false, args: () => ({}) },
    activity: { query: SyncActivity, restore: false, args: () => ({}) },
    orders: {
      query: PurchaseOrderPage,
      restore: false,
      args: ({ props: { route }, queries }) => {
        const tab = route.search.tab ?? DEFAULT_PURCHASE_ORDER_TAB;
        const page = purchaseOrderList.requestPage(purchaseOrderList.viewOf(route.search));
        if (!Str.hasNonWhitespace(route.search.q ?? "")) {
          return { filters: { tab }, ...page };
        }
        return Option.match(AsyncResult.value(queries.suppliers), {
          onNone: () => undefined,
          onSome: (suppliers) => ({
            filters: orderFiltersOf(route.search, suppliers),
            ...page,
          }),
        });
      },
    },
    total: {
      query: PurchaseOrderCount,
      restore: false,
      args: ({ props: { route }, queries }) => {
        const tab = route.search.tab ?? DEFAULT_PURCHASE_ORDER_TAB;
        if (!Str.hasNonWhitespace(route.search.q ?? "")) {
          return { filters: { tab } };
        }
        return Option.match(AsyncResult.value(queries.suppliers), {
          onNone: () => undefined,
          onSome: (suppliers) => ({ filters: orderFiltersOf(route.search, suppliers) }),
        });
      },
    },
    openCount: { query: PurchaseOrderCount, restore: false, args: () => tabFilter("open") },
    draftsCount: { query: PurchaseOrderCount, restore: false, args: () => tabFilter("drafts") },
    closedCount: { query: PurchaseOrderCount, restore: false, args: () => tabFilter("closed") },
  },
}).make({
  init: () => ({}),
  update: ($, message) => {
    const { route } = $.props;
    const patch = (
      fields: Parameters<typeof Router.patchSearch<typeof AppRoute, typeof route>>[2],
      options?: { readonly history?: "push" | "replace"; readonly scroll?: boolean },
    ) => $.run(Router.patchSearch(AppRoute, route, fields, options).pipe(Command.asNoop));
    const view = purchaseOrderList.viewOf(route.search);
    return PurchasesPageMessage.match(message, {
      UpdatedSearch: ({ text }) => patch({ q: text || undefined, page: undefined }),
      SelectedTab: ({ tab }) =>
        patch({
          tab: tab === DEFAULT_PURCHASE_ORDER_TAB ? undefined : tab,
          page: undefined,
        }),
      ClickedSortColumn: ({ key }) => {
        const current: SortState = { key: view.sort, direction: view.desc ? "desc" : "asc" };
        const next = nextSort(current, key);
        return patch(
          next === undefined || !purchaseOrderList.isSort(next.key)
            ? { sort: undefined, desc: undefined, page: undefined }
            : {
                sort: next.key === purchaseOrderList.defaults.sort ? undefined : next.key,
                desc:
                  (next.direction === "desc") === purchaseOrderList.defaults.desc
                    ? undefined
                    : next.direction === "desc",
                page: undefined,
              },
        );
      },
      ClickedPreviousPage: () =>
        patch({ page: view.page > 1 ? view.page - 1 : undefined }, { scroll: true }),
      ClickedNextPage: () => patch({ page: view.page + 1 }, { scroll: true }),
      ClickedOrder: ({ id }) =>
        $.run(
          Router.push(AppRoute, AppRoute.Purchase({ params: { orderId: id }, search: {} })).pipe(
            Command.asNoop,
          ),
        ),
      HoveredOrder: ({ id }) => $.run(PrefetchHref.make({ href: orderUrl(id) })),
      ClickedNewOrder: () => patch({ new: true }),
      RequestedCloseBuilder: () => patch({ new: undefined }),
      CreatedOrders: ({ orderIds }) => {
        const [only] = orderIds;
        return orderIds.length === 1 && only !== undefined
          ? $.run(
              Router.push(
                AppRoute,
                AppRoute.Purchase({ params: { orderId: only }, search: {} }),
              ).pipe(Command.asNoop),
            )
          : patch({ new: undefined, tab: "drafts", page: undefined });
      },
    });
  },
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h) => {
    const { search } = h.props.route;
    const view = purchaseOrderList.viewOf(search);
    const tab = search.tab ?? DEFAULT_PURCHASE_ORDER_TAB;
    const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
    const suppliers = AsyncResult.value(h.queries.suppliers);
    const searching = Str.hasNonWhitespace(search.q ?? "");

    const orders = AsyncResult.value(h.queries.orders);
    const total = AsyncResult.value(h.queries.total);
    const initial = Option.isNone(orders) || Option.isNone(total);
    const loading = AsyncResult.isWaiting(h.queries.orders);
    const failed = AsyncResult.isFailure(h.queries.orders) ? h.queries.orders : undefined;

    const newOrderButton = (variant: "default" | "outline") =>
      Button(h, { variant })
        .disabled(gate.blocked)
        .on("click", PurchasesPageMessage.ClickedNewOrder())
        .children(Icon(h, Add01Icon), "New order");

    const count = (result: AsyncResult.AsyncResult<number, unknown>) =>
      Option.match(AsyncResult.value(result), { onNone: () => "", onSome: formatNumber });

    const counts = {
      open: count(h.queries.openCount),
      drafts: count(h.queries.draftsCount),
      closed: count(h.queries.closedCount),
    };

    const content = () => {
      if (failed !== undefined) {
        return DetailLoadError(h, { error: failed.cause, subject: "purchase orders" });
      }
      if (!initial && total.value === 0 && !searching) {
        const empty = TAB_EMPTY[tab];
        return Card(h, {
          flush: true,
          children: [
            Empty(h).children(
              EmptyHeader(h).children(
                EmptyMedia(h).children(Icon(h, ShoppingBasket01Icon)),
                EmptyTitle(h).children(empty.title),
                EmptyDescription(h).children(empty.description),
              ),
              EmptyContent(h).children(
                h.div.class("flex items-center gap-2").children(
                  newOrderButton("default"),
                  Button(h, {
                    element: h.a.attr("href", AppRoute.print(AppRoute.Restock({ search: {} }))),
                    size: "sm",
                    variant: "outline",
                  }).children("Order from Restock"),
                ),
              ),
            ),
          ],
        });
      }
      const names = Option.match(suppliers, {
        onNone: () => new Map<string, string>(),
        onSome: supplierNamesOf,
      });
      const fallbackSupplier = Option.isSome(suppliers) ? UNKNOWN_SUPPLIER : EMPTY;
      const rows: ReadonlyArray<OrderRow> = Option.match(orders, {
        onNone: () => [],
        onSome: (items) =>
          items.map((order) => ({
            ...order,
            supplierName: names.get(order.supplierId) ?? fallbackSupplier,
          })),
      });
      const columns: ReadonlyArray<DataTableColumn<typeof PurchasesPageMessage.Type, OrderRow>> = [
        {
          key: "orderNumber",
          title: "Order",
          sortable: true,
          cell: (order) =>
            h.a
              .attr("href", orderUrl(order.id))
              .class("font-medium tabular-nums hover:underline")
              .children(formatOrderNumber(order.orderNumber)),
        },
        {
          key: "supplier",
          title: "Supplier",
          text: true,
          cell: (order) => h.span.class("block truncate").children(order.supplierName),
        },
        {
          key: "status",
          title: "Status",
          cell: (order) => ToneLabel(h, PROGRESS_META[orderProgress(order)]),
        },
        {
          key: "lines",
          title: "Lines",
          align: "end",
          cell: (order) => formatNumber(order.items.length),
        },
        {
          key: "received",
          title: "Received",
          align: "end",
          cell: (order) => {
            const units = orderUnits(order.items);
            return units.ordered === 0
              ? h.span.class("text-muted-foreground").children(EMPTY)
              : h.span
                  .class(units.received === 0 ? "text-muted-foreground" : "")
                  .children(`${formatNumber(units.received)} / ${formatNumber(units.ordered)}`);
          },
        },
        {
          key: "total",
          title: "Total",
          align: "end",
          cell: (order) => h.span.class("font-medium").children(formatPrice(order.total)),
        },
        {
          key: "createdAt",
          title: "Created",
          align: "end",
          sortable: true,
          cell: (order) =>
            h.span
              .attr("title", formatDateTime(order.createdAt))
              .class("text-muted-foreground tabular-nums")
              .children(formatInvoiceTime(order.createdAt, h.reads.clock.now)),
        },
      ];
      return ListView(h, {
        initial,
        loading,
        onNext: PurchasesPageMessage.ClickedNextPage(),
        onPrevious: PurchasesPageMessage.ClickedPreviousPage(),
        page: view.page,
        pageSize: view.size,
        total: Option.getOrElse(total, () => 0),
        table: {
          columns,
          empty: "No orders match this search.",
          onRowClick: (order) => PurchasesPageMessage.ClickedOrder({ id: order.id }),
          onRowIntent: (order) => PurchasesPageMessage.HoveredOrder({ id: order.id }),
          onSort: (key) => PurchasesPageMessage.ClickedSortColumn({ key }),
          rowKey: (order) => order.id,
          rows,
          sort: { key: view.sort, direction: view.desc ? "desc" : "asc" },
        },
      });
    };

    return PageLayout(h).children(
      PageHeader(h).children(
        PageHeading(h).class("me-2 shrink-0").children("Purchases"),
        InputGroup(h)
          .class("me-auto w-64 min-w-32")
          .children(
            InputGroupAddon(h, "start").children(Icon(h, Search01Icon)),
            InputGroupInput(h, {
              props: { value: search.q ?? "" },
              onUpdate: ({ value }) => PurchasesPageMessage.UpdatedSearch({ text: value }),
              element: h.input.attrs({
                "aria-label": "Search by supplier",
                placeholder: "Search by supplier",
                type: "search",
              }),
            }),
          ),
        Button(h, {
          element: h.a.attr("href", AppRoute.print(AppRoute.Suppliers())),
          variant: "outline",
        }).children("Suppliers"),
        newOrderButton(
          Option.isSome(total) && total.value === 0 && !searching ? "outline" : "default",
        ),
      ),
      PurchasingGateNotice(h, gate),
      Tabs(h, {
        props: { tabs: PURCHASE_ORDER_TABS.map((value) => ({ value })), value: tab },
        onEmit: {
          Selected: ({ value }) =>
            isPurchaseOrderTab(value)
              ? PurchasesPageMessage.SelectedTab({ tab: value })
              : undefined,
        },
        view: (tabs) => [
          tabs.list
            .attr("aria-label", "Order status")
            .children(
              PURCHASE_ORDER_TABS.map((value) =>
                tabs
                  .tab(value)
                  .children(
                    TAB_LABEL[value],
                    counts[value] !== "" &&
                      h.span.class("text-muted-foreground tabular-nums").children(counts[value]),
                  ),
              ),
            ),
        ],
      }),
      content(),
      search.new === true &&
        OrderBuilder(h, {
          key: "builder",
          props: {},
          onEmit: {
            RequestedClose: () => PurchasesPageMessage.RequestedCloseBuilder(),
            Created: ({ orderIds }) => PurchasesPageMessage.CreatedOrders({ orderIds }),
          },
        }),
    );
  },
});
