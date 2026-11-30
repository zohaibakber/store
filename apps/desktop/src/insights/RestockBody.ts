import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html";
import {
  Cancel01Icon,
  Download01Icon,
  InformationCircleIcon,
  Search01Icon,
  ShoppingBasket01Icon,
} from "@hugeicons/core-free-icons";
import {
  InsightsContext,
  MAX_RESTOCK_PAGE_ROWS,
  ProductId,
  PurchaseOrderId,
  RESTOCK_VIEWS,
  RestockCursor,
  roundedMoney,
  type InsightsSummary as InsightsSummaryRecord,
  type ProductInsight,
  type RestockView,
} from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { type DataTableColumn } from "@/components/DataTable";
import { DetailLoadError } from "@/components/DetailLoadError";
import { Icon } from "@/components/Icon";
import { buyListHeader, buyListLine, downloadText } from "@/components/insights/buy-list";
import {
  describeDemand,
  formatOrder,
  formatRate,
  formatStockCover,
  RESTOCK_PAGE_SIZE,
  restockActionCount,
} from "@/components/insights/presentation";
import { ListView } from "@/components/ListView";
import { PageLoading } from "@/components/Loading";
import { PageHeading, PageToolbar } from "@/components/PageLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { ReadError } from "@/domain/ReadError";
import { titleOf } from "@/domain/RouteMeta";
import { InsightsBuilding } from "@/insights/InsightsBuilding";
import { PlanningButton, PlanningSheet } from "@/insights/PlanningSheet";
import { productHref } from "@/insights/SectionParts";
import { failureSurface, RestockExportStale } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { EMPTY, formatNumber } from "@/lib/format";
import { BuilderLine, OrderBuilder, SaveOrderDrafts } from "@/purchases/OrderBuilder";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { CreateSupplier } from "@/purchases/SupplierPicker";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { LearnedSupplierIds } from "@/queries/LearnedSupplierIds";
import { OpenOrderLines } from "@/queries/OpenOrderLines";
import { RestockPage } from "@/queries/RestockPage";
import { SearchProductStock } from "@/queries/SearchProductStock";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Checkbox } from "@/ui/Checkbox";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";
import { Kbd } from "@/ui/Kbd";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import { Tabs } from "@/ui/Tabs";
import { Toast, ToastProvider } from "@/ui/Toast";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

const VIEW_LABEL = {
  action: "Needs action",
  out: "Out of stock",
  critical: "Running out",
  low: "Reorder",
  overstock: "Overstocked",
  dead: "Not selling",
  all: "All",
} satisfies Record<RestockView, string>;

const RESTOCK_EMPTY = {
  action: "Nothing needs ordering right now.",
  out: "No selling product has run out.",
  critical: "Nothing runs out before a delivery could arrive.",
  low: "Nothing is at its reorder point.",
  overstock: "Nothing has far more stock than it needs.",
  dead: "Every stocked product has sold recently.",
  all: "No products yet.",
} satisfies Record<RestockView, string>;

const DEFAULT_VIEW: RestockView = "action";

const RestockBodyMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { text: Schema.String },
  PressedSearchKey: { key: Schema.String },
  ClickedClearSearch: {},
  PressedSlash: {},
  PickedView: { value: Schema.String },
  RequestedOpenViewSelect: {},
  RequestedCloseViewSelect: {},
  ClickedPreviousPage: {},
  ClickedNextPage: {},
  ChangedRestockPage: { expired: Schema.Boolean },
  ToggledRow: { productId: ProductId },
  ToggledAllRows: { checked: Schema.Boolean },
  ClickedClearSelection: {},
  ClickedOrderSelected: {},
  RequestedCloseBuilder: {},
  CreatedOrders: { orderIds: Schema.Array(PurchaseOrderId) },
  ClickedExport: {},
  SucceededExportBuyList: {},
  FailedExportBuyList: { message: Schema.String },
  RequestedOpenPlanning: {},
  RequestedClosePlanning: {},
});

const EXPORT_STALE_COPY = "The insights were recalculated. Try again in a moment.";

export class ExportBuyList extends Command.Service<ExportBuyList>()("insights/ExportBuyList", {
  args: { context: InsightsContext },
  success: RestockBodyMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ insights }) =>
        ({ context }) =>
          Stream.paginate<RestockCursor | null, ProductInsight, ReadError | RestockExportStale>(
            null,
            Effect.fnUntraced(function* (cursor: RestockCursor | null) {
              const page = yield* Effect.flatMap(insights, (client) =>
                client("RestockPage", {
                  context,
                  request: {
                    filters: { view: "all", ordersOnly: true },
                    cursor,
                    limit: MAX_RESTOCK_PAGE_ROWS,
                  },
                }),
              );
              if (page.cursorExpired) return yield* new RestockExportStale();
              return [
                page.rows,
                page.nextCursor === null ? Option.none() : Option.some(page.nextCursor),
              ] as const;
            }),
          ).pipe(
            Stream.runCollect,
            Effect.map((rows) => {
              downloadText(
                "buy-list.csv",
                [buyListHeader(), ...rows.map(buyListLine).filter((line) => line !== null)].join(
                  "\r\n",
                ),
                "text/csv;charset=utf-8",
              );
              return RestockBodyMessage.SucceededExportBuyList();
            }),
            Effect.catch((failure) =>
              Effect.succeed(
                RestockBodyMessage.FailedExportBuyList({
                  message:
                    failure._tag === "RestockExportStale"
                      ? EXPORT_STALE_COPY
                      : failureSurface(failure).message,
                }),
              ),
            ),
          ),
    ),
  );
}

const viewCount = (summary: InsightsSummaryRecord, view: RestockView) => {
  const { counts } = summary;
  switch (view) {
    case "action":
      return restockActionCount(counts);
    case "all":
      return restockActionCount(counts) + counts.dead + counts.overstock + counts.healthy;
    default:
      return counts[view];
  }
};

const draftLineOf = (insight: ProductInsight): BuilderLine => ({
  productId: insight.productId,
  name: insight.name,
  strength: null,
  quantity: insight.order?.quantity ?? 1,
  quantityType: insight.tracksPacks ? "pack" : "unit",
  unitsPerPack: insight.unitsPerPack,
  tracksPacks: insight.tracksPacks,
  packCost:
    insight.unitCost === null ? null : roundedMoney(insight.unitCost * insight.unitsPerPack),
});

const trendArrow = (trend: ProductInsight["demand"]["trend"]) =>
  trend === "rising" ? " ↑" : trend === "falling" ? " ↓" : "";

const pageArgs = (
  props: {
    readonly route: { readonly search: { readonly view?: RestockView | undefined } };
    readonly context: InsightsContext;
  },
  search: string,
  cursor: RestockCursor | null,
) => {
  const term = search.trim();
  return {
    context: props.context,
    request: {
      filters: {
        view: props.route.search.view ?? DEFAULT_VIEW,
        search: term === "" ? undefined : term,
      },
      cursor,
      limit: RESTOCK_PAGE_SIZE,
    },
  };
};

const SearchInput = Html.ref("RestockSearchInput", "input");

const HEADER_CHECKBOX = "restock-select-all";

export const RestockBodyNoDeps = Html.component({
  name: "RestockBody",
  props: Schema.Struct({
    route: AppRoute.subset(["Restock"]),
    context: InsightsContext,
  }),
  model: Schema.Struct({
    search: Schema.String,
    cursors: Schema.Array(Schema.NullOr(RestockCursor)),
    selected: Schema.Array(BuilderLine),
    viewSelectOpen: Schema.Boolean,
    exporting: Schema.Boolean,
    builderOpen: Schema.Boolean,
    planning: Schema.Boolean,
  }),
  message: RestockBodyMessage,
  reads: { session: SessionProvider },
  queries: {
    summary: { query: InsightsSummary, args: ({ props }) => ({ context: props.context }) },
    activity: { query: SyncActivity, args: () => ({}) },
    page: {
      query: RestockPage,
      debounce: "200 millis",
      args: ({ model, props }) =>
        pageArgs(props, model.search, model.cursors[model.cursors.length - 1] ?? null),
      onChange: (result) =>
        RestockBodyMessage.ChangedRestockPage({
          expired: AsyncResult.isSuccess(result) && result.value.cursorExpired,
        }),
    },
    first: {
      query: RestockPage,
      debounce: "200 millis",
      args: ({ model, props }) => pageArgs(props, model.search, null),
    },
  },
}).make({
  init: () => ({
    search: "",
    cursors: [null],
    selected: [],
    viewSelectOpen: false,
    exporting: false,
    builderOpen: false,
    planning: false,
  }),
  update: ($, message) => {
    const pageRows = AsyncResult.isSuccess($.queries.page) ? $.queries.page.value.rows : [];
    const isSelected = (productId: ProductId) =>
      $.model.selected.some((line) => line.productId === productId);
    return RestockBodyMessage.match(message, {
      UpdatedSearch: ({ text }) => $.evolve({ search: text, cursors: [null] }),
      PressedSearchKey: ({ key }) =>
        key === "Escape" && $.model.search !== ""
          ? $.evolve({ search: "", cursors: [null] })
          : $.model,
      ClickedClearSearch: () => $.evolve({ search: "", cursors: [null] }),
      PressedSlash: () =>
        $.run(HtmlCommand.focus(SearchInput, () => undefined).pipe(Command.asNoop)),
      PickedView: ({ value }) => {
        const view = RESTOCK_VIEWS.find((candidate) => candidate === value);
        return view === undefined
          ? $.evolve({ viewSelectOpen: false })
          : $.evolve({ cursors: [null], viewSelectOpen: false }).run(
              Router.patchSearch(AppRoute, $.props.route, {
                view: view === DEFAULT_VIEW ? undefined : view,
              }).pipe(Command.asNoop),
            );
      },
      RequestedOpenViewSelect: () => $.evolve({ viewSelectOpen: true }),
      RequestedCloseViewSelect: () => $.evolve({ viewSelectOpen: false }),
      ClickedPreviousPage: () =>
        $.model.cursors.length > 1
          ? $.evolve({ cursors: (cursors) => cursors.slice(0, -1) })
          : $.model,
      ClickedNextPage: () => {
        const next = AsyncResult.isSuccess($.queries.page) ? $.queries.page.value.nextCursor : null;
        return next === null ? $.model : $.evolve({ cursors: (cursors) => [...cursors, next] });
      },
      ChangedRestockPage: ({ expired }) =>
        expired && $.model.cursors.length > 1 ? $.evolve({ cursors: [null] }) : $.model,
      ToggledRow: ({ productId }) => {
        if (isSelected(productId)) {
          return $.evolve({
            selected: (selected) => selected.filter((line) => line.productId !== productId),
          });
        }
        const row = pageRows.find((candidate) => candidate.productId === productId);
        return row === undefined
          ? $.model
          : $.evolve({ selected: (selected) => [...selected, draftLineOf(row)] });
      },
      ToggledAllRows: ({ checked }) =>
        checked
          ? $.evolve({
              selected: (selected) => [
                ...selected,
                ...pageRows
                  .filter((row) => !selected.some((line) => line.productId === row.productId))
                  .map(draftLineOf),
              ],
            })
          : $.evolve({
              selected: (selected) =>
                selected.filter(
                  (line) => !pageRows.some((row) => row.productId === line.productId),
                ),
            }),
      ClickedClearSelection: () => $.evolve({ selected: [] }),
      ClickedOrderSelected: () =>
        $.model.selected.length === 0 ? $.model : $.evolve({ builderOpen: true }),
      RequestedCloseBuilder: () => $.evolve({ builderOpen: false }),
      CreatedOrders: ({ orderIds }) => {
        const [only] = orderIds;
        const cleared = $.evolve({ builderOpen: false, selected: [] });
        return orderIds.length === 1 && only !== undefined
          ? cleared.run(
              Router.push(
                AppRoute,
                AppRoute.Purchase({ params: { orderId: only }, search: {} }),
              ).pipe(Command.asNoop),
            )
          : cleared.run(
              Router.push(AppRoute, AppRoute.Purchases({ search: { tab: "drafts" } })).pipe(
                Command.asNoop,
              ),
            );
      },
      ClickedExport: () =>
        $.model.exporting
          ? $.model
          : $.evolve({ exporting: true }).run(ExportBuyList.make({ context: $.props.context })),
      SucceededExportBuyList: () => $.evolve({ exporting: false }),
      FailedExportBuyList: ({ message }) =>
        $.evolve({ exporting: false }).send(
          ToastProvider,
          Toast.error({
            id: "buy-list-export",
            title: "Couldn't export the buy list",
            description: message,
          }),
        ),
      RequestedOpenPlanning: () => $.evolve({ planning: true }),
      RequestedClosePlanning: () => $.evolve({ planning: false }),
    });
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([{ key: "/", message: RestockBodyMessage.PressedSlash() }]),
  ],
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h, model) => {
    const { route, context } = h.props;
    const view = route.search.view ?? DEFAULT_VIEW;
    const summaryResult = h.queries.summary;
    const summary = AsyncResult.isSuccess(summaryResult) ? summaryResult.value.summary : null;
    const heading = PageHeading(h).class("me-auto").children("Restock");

    if (!AsyncResult.isSuccess(summaryResult)) {
      return AsyncResult.isFailure(summaryResult)
        ? DetailLoadError(h, { error: summaryResult.cause, subject: "insights" })
        : PageLoading(h);
    }
    if (summary === null) {
      return h.div
        .class("flex w-full flex-col gap-4")
        .children(
          PageToolbar(h).children(heading),
          InsightsBuilding(h, summaryResult.value.status),
        );
    }

    const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
    const pageResult = h.queries.page;
    const rows = AsyncResult.isSuccess(pageResult) ? pageResult.value.rows : [];
    const total = AsyncResult.isSuccess(h.queries.first) ? (h.queries.first.value.total ?? 0) : 0;
    const loading = !AsyncResult.isSuccess(pageResult) || AsyncResult.isWaiting(pageResult);
    const pageIndex = model.cursors.length - 1;
    const selectedIds = new Set(model.selected.map((line) => line.productId));
    const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(row.productId));
    const someSelected = rows.some((row) => selectedIds.has(row.productId));

    const twoLine = (primary: string, secondary: string, title?: string) =>
      h.div
        .class("-my-1 flex min-w-0 flex-col gap-0.5")
        .attr("title", title)
        .children(
          h.span.class("truncate text-sm leading-tight").children(primary),
          h.span.class("truncate text-xs leading-tight text-muted-foreground").children(secondary),
        );

    type Row = ProductInsight;
    type Column = DataTableColumn<typeof RestockBodyMessage.Type, Row>;
    const columns: ReadonlyArray<Column> = [
      {
        key: "select",
        title: "Select",
        head: Checkbox(h, {
          key: HEADER_CHECKBOX,
          element: h.button.attr("aria-label", "Select all products on this page"),
          props: {
            checked: allSelected,
            indeterminate: !allSelected && someSelected,
            disabled: rows.length === 0,
          },
          onEmit: { Toggled: ({ checked }) => RestockBodyMessage.ToggledAllRows({ checked }) },
        }),
        cell: (row) =>
          h.div.class("relative z-10").children(
            Checkbox(h, {
              key: row.productId,
              element: h.button.attr("aria-label", `Select ${row.name}`),
              props: { checked: selectedIds.has(row.productId) },
              onEmit: {
                Toggled: () => RestockBodyMessage.ToggledRow({ productId: row.productId }),
              },
            }),
          ),
      },
      {
        key: "name",
        title: "Product",
        cell: (row) =>
          h.div.class("w-40 max-w-40 lg:w-56 lg:max-w-56 xl:w-72 xl:max-w-72").children(
            h.div.class("-my-1 flex min-w-0 flex-col gap-0.5").children(
              h.span.class("truncate text-sm leading-tight").children(
                h.a
                  .attrs({ href: productHref(row.productId), title: row.name })
                  .class(
                    "font-medium outline-none before:absolute before:inset-0 hover:underline focus-visible:underline",
                  )
                  .children(row.name),
              ),
              h.span
                .class("truncate text-xs leading-tight text-muted-foreground")
                .children(`${row.categoryName ?? "Uncategorized"} · Class ${row.abc}`),
            ),
          ),
      },
      { key: "status", title: "Status", cell: (row) => StatusBadge(h, row.status) },
      {
        key: "onHand",
        title: "On hand",
        align: "end",
        cell: (row) => twoLine(formatNumber(row.usableUnits), formatStockCover(row)),
      },
      {
        key: "demand",
        title: "Demand",
        align: "end",
        cell: (row) =>
          twoLine(
            `${formatRate(row.demand.dailyRate)} / day${trendArrow(row.demand.trend)}`,
            `${formatNumber(row.units30d)} in 30 days`,
            describeDemand(row.demand),
          ),
      },
      {
        key: "reorderAt",
        title: "Reorder at",
        align: "end",
        cell: (row) => formatNumber(row.reorderPoint),
      },
      {
        key: "order",
        title: "Suggested order",
        align: "end",
        cell: (row) =>
          row.order === null
            ? h.span.class("text-muted-foreground").children(EMPTY)
            : h.div
                .class("-my-1 flex min-w-0 flex-col gap-0.5")
                .children(
                  h.span
                    .class("truncate text-sm leading-tight font-medium")
                    .children(formatOrder(row.order)),
                  h.span
                    .class("truncate text-xs leading-tight text-muted-foreground")
                    .children(
                      row.order.cost === null ? "No cost price" : formatPrice(row.order.cost),
                    ),
                ),
      },
    ];

    const search = InputGroup(h)
      .class("me-auto w-64 shrink-0")
      .children(
        InputGroupInput(h, {
          size: "sm",
          props: { value: model.search },
          onUpdate: ({ value }) => RestockBodyMessage.UpdatedSearch({ text: value }),
          element: h.input
            .ref(SearchInput)
            .attrs({
              "aria-keyshortcuts": "/",
              "aria-label": "Search products",
              placeholder: "Search products",
              role: "searchbox",
              type: "search",
            })
            .on("keydown", ({ key }) => RestockBodyMessage.PressedSearchKey({ key })),
        }),
        InputGroupAddon(h, { align: "inline-start" }).children(
          Icon(h, Search01Icon).attr("aria-hidden", "true"),
        ),
        InputGroupAddon(h, { align: "inline-end" }).children(
          model.search !== ""
            ? Button(h, { size: "icon-xs", variant: "ghost" })
                .attr("aria-label", "Clear search")
                .on("click", RestockBodyMessage.ClickedClearSearch())
                .children(Icon(h, Cancel01Icon).attr("aria-hidden", "true"))
            : Kbd(h).children("/"),
        ),
      );

    const viewItems = RESTOCK_VIEWS.map((value) => ({
      value,
      label: `${VIEW_LABEL[value]} · ${formatNumber(viewCount(summary, value))}`,
    }));

    const tabs = Tabs(h, {
      key: "view-tabs",
      props: { tabs: RESTOCK_VIEWS.map((value) => ({ value })), value: view },
      onEmit: { Selected: ({ value }) => RestockBodyMessage.PickedView({ value }) },
      element: h.div.class("hidden min-w-0 overflow-x-auto lg:block"),
      view: (t) => [
        t.list.attr("aria-label", "Stock view").children(
          RESTOCK_VIEWS.map((value) =>
            t.tab(value).children(
              VIEW_LABEL[value],
              Badge(h, { variant: "outline" })
                .class("tabular-nums")
                .children(formatNumber(viewCount(summary, value))),
            ),
          ),
        ),
      ],
    });

    const viewSelect = Select(h, {
      key: "view-select",
      props: { open: model.viewSelectOpen, value: view, items: viewItems },
      onEmit: {
        RequestedOpen: () => RestockBodyMessage.RequestedOpenViewSelect(),
        RequestedClose: () => RestockBodyMessage.RequestedCloseViewSelect(),
        Picked: ({ value }) => RestockBodyMessage.PickedView({ value: String(value) }),
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.class("lg:hidden").children(
          SelectTrigger(h, select).attr("aria-label", "Stock view").class("w-56"),
          SelectPopup(h, select, {
            children: viewItems.map(({ label, value }) =>
              SelectItem(h, select, { children: [label], value }),
            ),
          }),
        ),
    });

    const policy = context.policy;
    const policyInfo = Tooltip(h, {
      key: "policy-info",
      props: {},
      view: (tooltip) =>
        h.div(
          tooltip
            .trigger(
              Button(h, { size: "icon-xs", variant: "ghost" }).attr(
                "aria-label",
                "How suggestions work",
              ),
            )
            .children(Icon(h, InformationCircleIcon).attr("aria-hidden", "true")),
          TooltipPopup(h, tooltip, {
            children: [
              h.div
                .class("max-w-72")
                .children(
                  `Forecasts use each product's last 90 days on this device. Reorder points cover a ${
                    Math.round(policy.serviceLevel * 1000) / 10
                  }% service level over a ${policy.leadDays}-day lead time, and orders last ${policy.coverDays} more days. Check open supplier orders before buying.`,
                ),
            ],
          }),
        ),
    });

    return h.div.class("flex w-full flex-col gap-3").children(
      PageToolbar(h).children(
        PageHeading(h).class("me-2 shrink-0").children("Restock"),
        search,
        Button(h, { size: "sm", variant: "outline" })
          .disabled(model.exporting || summary.inventory.reorderCount === 0)
          .on("click", RestockBodyMessage.ClickedExport())
          .children(Icon(h, Download01Icon).attr("aria-hidden", "true"), "Export"),
        PlanningButton(h, RestockBodyMessage.RequestedOpenPlanning()),
        model.selected.length > 0 &&
          Button(h, { size: "icon-sm", variant: "ghost" })
            .attr("aria-label", "Clear selection")
            .on("click", RestockBodyMessage.ClickedClearSelection())
            .children(Icon(h, Cancel01Icon).attr("aria-hidden", "true")),
        Button(h, { size: "sm" })
          .disabled(gate.blocked || model.selected.length === 0)
          .on("click", RestockBodyMessage.ClickedOrderSelected())
          .children(
            Icon(h, ShoppingBasket01Icon).attr("aria-hidden", "true"),
            "Order selected",
            model.selected.length > 0 &&
              Badge(h, { variant: "secondary" }).children(
                h.span.class("tabular-nums").children(formatNumber(model.selected.length)),
              ),
          ),
      ),
      PurchasingGateNotice(h, gate),
      h.div.class("flex items-center gap-2").children(tabs, viewSelect, policyInfo),
      ListView(h, {
        loading,
        page: pageIndex,
        pageSize: RESTOCK_PAGE_SIZE,
        total,
        onPrevious: RestockBodyMessage.ClickedPreviousPage(),
        onNext: RestockBodyMessage.ClickedNextPage(),
        table: {
          columns,
          rows,
          rowKey: (row) => row.productId,
          empty: RESTOCK_EMPTY[view],
        },
      }),
      model.builderOpen &&
        OrderBuilder(h, {
          key: "builder",
          props: { seed: model.selected },
          onEmit: {
            RequestedClose: () => RestockBodyMessage.RequestedCloseBuilder(),
            Created: ({ orderIds }) => RestockBodyMessage.CreatedOrders({ orderIds }),
          },
        }),
      model.planning &&
        PlanningSheet(h, {
          key: "planning",
          props: { policy },
          onEmit: { RequestedClose: () => RestockBodyMessage.RequestedClosePlanning() },
        }),
    );
  },
});

export const RestockBody = RestockBodyNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      InsightsSummary.layer,
      SyncActivity.layer,
      RestockPage.layer,
      ExportBuyList.layer,
      Suppliers.layer,
      SaveOrderDrafts.layer,
      SearchProductStock.layer,
      LearnedSupplierIds.layer,
      OpenOrderLines.layer,
      CreateSupplier.layer,
    ),
  ),
);
