import {
  Add01Icon,
  Cancel01Icon,
  ColumnsThreeCogIcon,
  FilterIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { InsightsContext, ProductId, type ProductInsight } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import { Command, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";

import { DataTableColumn, nextSort } from "@/components/DataTable";
import { Icon } from "@/components/Icon";
import { ListView } from "@/components/ListView";
import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import { StatusLabel } from "@/components/StatusBadge";
import { insightsContextOf } from "@/domain/InsightsContext";
import { canonicalIds } from "@/domain/ReplicaRead";
import {
  facetsFrom,
  PRODUCT_LIST_FACETS,
  productFiltersPayload,
  productPagePayload,
} from "@/inventory/product-list";
import { EMPTY, formatNumber } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { staffAllows } from "@/products/access";
import { FilterCombobox } from "@/products/FilterCombobox";
import { productList, type ProductListView } from "@/products/list";
import { requestOf, searchOf, viewOf } from "@/products/ProductListView";
import { formatStock } from "@/products/stock";
import { StockTiles } from "@/products/StockTiles";
import { Categories } from "@/queries/Categories";
import { ProductInsightsBatch } from "@/queries/ProductInsightsBatch";
import { ProductPage } from "@/queries/ProductPage";
import { ProductSummary } from "@/queries/ProductSummary";
import { AppRoute } from "@/routes";
import { PrefetchHref } from "@/shell/PrefetchRoute";
import { Button } from "@/ui/Button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";
import { Kbd } from "@/ui/Kbd";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuSeparator,
} from "@/ui/Menu";
import { Popover, PopoverPopup } from "@/ui/Popover";
import { PagePanel, PageSearchShortcut } from "@/workspace/PagePanel";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SearchInput = Html.ref("ProductsSearchInput", "input");

const FILTER_COLUMNS = ["category", "composition", "aisle", "strength"] as const;
const FilterColumn = Schema.Literals(FILTER_COLUMNS);

const ProductsPageMessage = UiSchema.TaggedEnum({
  UpdatedSearch: { text: Schema.String },
  CommittedSearch: { text: Schema.String },
  PressedSearchKey: { key: Schema.String },
  ClickedClearSearch: {},
  PressedSlash: {},
  ClickedSort: { key: Schema.String },
  ClickedPreviousPage: {},
  ClickedNextPage: {},
  PickedFilterValue: { column: FilterColumn, value: Schema.NullOr(Schema.String) },
  ClickedClearFilters: {},
  RequestedOpenFilters: {},
  RequestedCloseFilters: {},
  RequestedOpenColumns: {},
  RequestedCloseColumns: {},
  PickedColumn: { column: Schema.String, shown: Schema.Boolean },
  ClickedProductRow: { id: ProductId },
  HoveredProductRow: { id: ProductId },
  ChangedProductTotal: { count: Schema.Option(Schema.Number) },
  ChangedNarrowWindow: { narrow: Schema.Boolean },
});

const DebounceProductSearch = Command.make(
  "DebounceProductSearch",
  { args: { text: Schema.String }, mode: "switch" },
  ({ text }) =>
    Effect.sleep("100 millis").pipe(Effect.as(ProductsPageMessage.CommittedSearch({ text }))),
);

const hasActiveFilters = (view: ProductListView) =>
  view.q !== undefined ||
  view.category !== undefined ||
  view.aisle !== undefined ||
  view.composition !== undefined ||
  view.strength !== undefined;

const noop = () => undefined;

const COLUMN_LABELS = [
  ["category", "Category"],
  ["stock", "Stock"],
  ["status", "Status"],
  ["unitPrice", "Unit price"],
  ["retailPrice", "Retail price"],
  ["purchasePrice", "Purchase price"],
  ["aisle", "Aisle"],
  ["composition", "Composition"],
  ["unitsPerPack", "Units / pack"],
  ["updatedAt", "Updated"],
] as const;

const OFF_BY_DEFAULT: ReadonlySet<string> = new Set([
  "unitPrice",
  "purchasePrice",
  "unitsPerPack",
  "updatedAt",
]);

export const ProductsPageBody = Html.component({
  name: "ProductsPageBody",
  props: Schema.Struct({
    route: AppRoute.subset(["Products"]),
    context: InsightsContext,
  }),
  model: Schema.Struct({
    searchDraft: Schema.NullOr(Schema.String),
    filtersOpen: Schema.Boolean,
    columnsOpen: Schema.Boolean,
    shown: Schema.Record(Schema.String, Schema.Boolean),
    narrow: Schema.Boolean,
  }),
  message: ProductsPageMessage,
  reads: {
    panel: {
      provider: PagePanel,
      optional: true,
      report: (m) =>
        m.searchDraft !== null ||
        m.filtersOpen ||
        m.columnsOpen ||
        !Record.isEmptyReadonlyRecord(m.shown),
    },
    status: WorkspaceStatus,
  },
  queries: {
    categories: { query: Categories, restore: false, args: () => ({}) },
    facets: {
      query: ProductSummary,
      restore: false,
      args: () => ({ filters: {}, distinct: PRODUCT_LIST_FACETS }),
      onChange: (result) =>
        ProductsPageMessage.ChangedProductTotal({
          count: Option.map(AsyncResult.value(result), ({ count }) => count),
        }),
    },
    rows: {
      query: ProductPage,
      restore: false,
      args: ({ props }) => productPagePayload(requestOf(viewOf(props.route.search))),
    },
    total: {
      query: ProductSummary,
      restore: false,
      args: ({ props }) => {
        const view = viewOf(props.route.search);
        return hasActiveFilters(view)
          ? { filters: productFiltersPayload(requestOf(view).filters), distinct: [] }
          : undefined;
      },
      onChange: (result) =>
        ProductsPageMessage.ChangedProductTotal({
          count: Option.map(AsyncResult.value(result), ({ count }) => count),
        }),
    },
    insights: {
      query: ProductInsightsBatch,
      restore: false,
      args: ({ props, queries }) => {
        if (!AsyncResult.isSuccess(queries.rows) || queries.rows.value.length === 0) {
          return undefined;
        }
        return {
          ids: canonicalIds(queries.rows.value.map((row) => row.id)),
          context: props.context,
        };
      },
    },
  },
}).make({
  init: () => ({
    searchDraft: null,
    filtersOpen: false,
    columnsOpen: false,
    shown: {},
    narrow: false,
  }),
  update: ($, message) => {
    const view = viewOf($.props.route.search);
    const categories = AsyncResult.isSuccess($.queries.categories)
      ? $.queries.categories.value
      : [];
    const navigate = (next: ProductListView) =>
      $.run(Router.patchSearch(AppRoute, $.props.route, searchOf(next)).pipe(Command.asNoop));
    return ProductsPageMessage.match(message, {
      UpdatedSearch: ({ text }) =>
        $.evolve({ searchDraft: text }).run(DebounceProductSearch.make({ text })),
      CommittedSearch: ({ text }) =>
        $.model.searchDraft !== text
          ? $.model
          : $.evolve({ searchDraft: null }).run(
              Router.patchSearch(
                AppRoute,
                $.props.route,
                searchOf({ ...view, q: text, page: 0 }),
              ).pipe(Command.asNoop),
            ),
      PressedSearchKey: ({ key }) => {
        const current = $.model.searchDraft ?? view.q ?? "";
        return key === "Escape" && current !== ""
          ? $.evolve({ searchDraft: null }).run(
              Router.patchSearch(
                AppRoute,
                $.props.route,
                searchOf({ ...view, q: undefined, page: 0 }),
              ).pipe(Command.asNoop),
            )
          : $.model;
      },
      ClickedClearSearch: () =>
        $.evolve({ searchDraft: null }).run(
          Router.patchSearch(
            AppRoute,
            $.props.route,
            searchOf({ ...view, q: undefined, page: 0 }),
          ).pipe(Command.asNoop),
        ),
      PressedSlash: () =>
        $.run(HtmlCommand.focus(SearchInput, () => undefined).pipe(Command.asNoop)),
      ClickedSort: ({ key }) => {
        const next = nextSort({ key: view.sort, direction: view.desc ? "desc" : "asc" }, key);
        return navigate(
          next !== undefined && productList.isSort(next.key)
            ? { ...view, sort: next.key, desc: next.direction === "desc", page: 0 }
            : {
                ...view,
                sort: productList.defaults.sort,
                desc: productList.defaults.desc,
                page: 0,
              },
        );
      },
      ClickedPreviousPage: () => navigate({ ...view, page: Math.max(0, view.page - 1) }),
      ClickedNextPage: () => navigate({ ...view, page: view.page + 1 }),
      PickedFilterValue: ({ column, value }) =>
        navigate({
          ...view,
          page: 0,
          ...(column === "category"
            ? { category: categories.find((category) => category.name === value)?.id }
            : { [column]: value ?? undefined }),
        }),
      ClickedClearFilters: () =>
        navigate({
          ...view,
          page: 0,
          category: undefined,
          aisle: undefined,
          composition: undefined,
          strength: undefined,
        }),
      RequestedOpenFilters: () => $.evolve({ filtersOpen: true }),
      RequestedCloseFilters: () => $.evolve({ filtersOpen: false }),
      RequestedOpenColumns: () => $.evolve({ columnsOpen: true }),
      RequestedCloseColumns: () => $.evolve({ columnsOpen: false }),
      PickedColumn: ({ column, shown }) =>
        $.evolve({ shown: (current) => ({ ...current, [column]: shown }) }),
      ClickedProductRow: ({ id }) =>
        $.run(
          Router.push(AppRoute, AppRoute.Product({ params: { productId: id } })).pipe(
            Command.asNoop,
          ),
        ),
      HoveredProductRow: ({ id }) =>
        $.run(
          PrefetchHref.make({
            href: AppRoute.print(AppRoute.Product({ params: { productId: id } })),
          }),
        ),
      ChangedNarrowWindow: ({ narrow }) => $.evolve({ narrow }),
      ChangedProductTotal: ({ count }) => {
        const effectiveCount = hasActiveFilters(view)
          ? Option.map(AsyncResult.value($.queries.total), (summary) => summary.count)
          : count;
        return Option.match(effectiveCount, {
          onNone: () => $.model,
          onSome: (total) => {
            const last = Math.max(0, Math.ceil(total / Math.max(1, view.size)) - 1);
            return view.page > last ? navigate({ ...view, page: last }) : $.model;
          },
        });
      },
    });
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(width < 64rem)", (narrow) =>
      ProductsPageMessage.ChangedNarrowWindow({ narrow }),
    ),
  ],
  view: (h, model) => {
    const view = viewOf(h.props.route.search);
    const categories = AsyncResult.isSuccess(h.queries.categories)
      ? h.queries.categories.value
      : [];
    const facets = facetsFrom(
      AsyncResult.isSuccess(h.queries.facets) ? h.queries.facets.value : { distinct: [] },
    );
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const shownRows = AsyncResult.isSuccess(h.queries.rows) ? h.queries.rows.value : [];
    const rows = shownRows.map((product) => ({
      ...product,
      categoryName: names.get(product.categoryId) ?? "Uncategorized",
    }));
    const totalResult = hasActiveFilters(view) ? h.queries.total : h.queries.facets;
    const total = AsyncResult.isSuccess(totalResult) ? totalResult.value.count : 0;
    const initial = !AsyncResult.isSuccess(h.queries.rows);
    const loading = AsyncResult.isWaiting(h.queries.rows);
    const manageStock = staffAllows(h.reads.status.staff, "manageStock");
    const viewReports = staffAllows(h.reads.status.staff, "viewReports");
    const context = h.props.context;
    const hasAisles = facets.aisle.length > 0;
    const searchValue = model.searchDraft ?? view.q ?? "";
    const insightsById = new Map<ProductId, ProductInsight>(
      AsyncResult.isSuccess(h.queries.insights)
        ? h.queries.insights.value.map((insight) => [insight.productId, insight] as const)
        : [],
    );

    const visible = (column: string) =>
      model.shown[column] ??
      (column === "aisle"
        ? hasAisles && !model.narrow
        : column === "composition"
          ? !model.narrow
          : !OFF_BY_DEFAULT.has(column));

    type Row = (typeof rows)[number];
    type Column = DataTableColumn<typeof ProductsPageMessage.Type, Row>;
    const muted = () => h.span.class("text-muted-foreground").children(EMPTY);
    const price = (value: number | null) => (value === null ? muted() : formatPrice(value));
    const text = (value: string | null) =>
      value
        ? h.span.attr("title", value).class("block max-w-64 truncate").children(value)
        : muted();
    const insightCell = (row: Row, field: "stock" | "status") => {
      const insight = insightsById.get(row.id) ?? null;
      if (insight === null) {
        return h.span.class("inline-block min-w-16 text-muted-foreground").children(EMPTY);
      }
      return field === "stock"
        ? h.span
            .class(
              "inline-block min-w-16",
              insight.onHandUnits === 0 ? "text-muted-foreground" : undefined,
            )
            .children(formatStock(insight.onHandUnits, insight.unitsPerPack, insight.tracksPacks))
        : h.span
            .class(
              "inline-block min-w-20",
              insight.status === "inactive" ? "text-muted-foreground" : undefined,
            )
            .children(StatusLabel(h, insight.status));
    };

    const purchasePriceColumn: Column = {
      key: "purchasePrice",
      title: "Purchase price",
      align: "end",
      sortable: true,
      cell: (row) => price(row.purchasePrice),
    };
    const allColumns: ReadonlyArray<Column> = [
      {
        key: "name",
        title: "Name",
        sortable: true,
        cell: (row) =>
          h.a
            .attr("href", AppRoute.print(AppRoute.Product({ params: { productId: row.id } })))
            .attr("title", row.name)
            .class("block max-w-80 truncate font-medium hover:underline")
            .children(
              row.name,
              row.strength &&
                h.span.class("ms-1.5 font-normal text-muted-foreground").children(row.strength),
            ),
      },
      { key: "category", title: "Category", cell: (row) => row.categoryName },
      { key: "stock", title: "Stock", align: "end", cell: (row) => insightCell(row, "stock") },
      { key: "status", title: "Status", cell: (row) => insightCell(row, "status") },
      {
        key: "unitPrice",
        title: "Unit price",
        align: "end",
        sortable: true,
        cell: (row) => price(row.unitPrice),
      },
      {
        key: "retailPrice",
        title: "Retail price",
        align: "end",
        sortable: true,
        cell: (row) => price(row.retailPrice),
      },
      ...(manageStock ? [purchasePriceColumn] : []),
      { key: "aisle", title: "Aisle", sortable: true, cell: (row) => text(row.aisle) },
      { key: "composition", title: "Composition", cell: (row) => text(row.composition) },
      {
        key: "unitsPerPack",
        title: "Units / pack",
        align: "end",
        sortable: true,
        cell: (row) => formatNumber(row.unitsPerPack),
      },
      {
        key: "updatedAt",
        title: "Updated",
        align: "end",
        sortable: true,
        cell: (row) => h.span.class("text-muted-foreground").children(formatDate(row.updatedAt)),
      },
    ];
    const columns = allColumns.filter((column) => column.key === "name" || visible(column.key));
    const menuColumns = COLUMN_LABELS.filter(([key]) => manageStock || key !== "purchasePrice");

    const filterValues = {
      category: categories.find((category) => category.id === view.category)?.name,
      composition: view.composition,
      aisle: view.aisle,
      strength: view.strength,
    };
    const filterOptions = {
      category: categories.map((category) => category.name),
      composition: facets.composition,
      aisle: facets.aisle,
      strength: facets.strength,
    };
    const filterLabels = {
      category: "Category",
      composition: "Composition",
      aisle: "Aisle",
      strength: "Strength",
    };
    const filtered = FILTER_COLUMNS.some((column) => filterValues[column] !== undefined);

    const search = InputGroup(h)
      .class("w-64 shrink-0 me-auto")
      .children(
        InputGroupInput(h, {
          size: "sm",
          props: { value: searchValue },
          onUpdate: ({ value }) => ProductsPageMessage.UpdatedSearch({ text: value }),
          element: h.input
            .ref(SearchInput)
            .attrs({
              "aria-keyshortcuts": "/",
              "aria-label": "Search products",
              placeholder: "Search products",
              role: "searchbox",
              type: "search",
            })
            .on("keydown", ({ key }) => ProductsPageMessage.PressedSearchKey({ key })),
        }),
        InputGroupAddon(h, { align: "inline-start" }).children(Icon(h, Search01Icon)),
        InputGroupAddon(h, { align: "inline-end" }).children(
          searchValue !== ""
            ? Button(h, { size: "icon-xs", variant: "ghost" })
                .attr("aria-label", "Clear search")
                .on("click", ProductsPageMessage.ClickedClearSearch())
                .children(Icon(h, Cancel01Icon))
            : Kbd(h).children("/"),
        ),
      );

    const filterMenu = Popover(h, {
      key: "filters",
      props: { open: model.filtersOpen, align: "end", triggerId: "products-filter-trigger" },
      onEmit: {
        RequestedOpen: () => ProductsPageMessage.RequestedOpenFilters(),
        RequestedClose: () => ProductsPageMessage.RequestedCloseFilters(),
        Settled: noop,
      },
      view: (popover) =>
        h.div(
          popover
            .trigger({
              element: Button(h, { size: "icon-sm", variant: "outline" })
                .attrs({ "aria-label": "Filter products", id: "products-filter-trigger" })
                .class("relative"),
            })
            .children(
              Icon(h, FilterIcon),
              filtered &&
                h.span
                  .attr("aria-hidden", "true")
                  .class(
                    "absolute top-1 right-1 size-2 rounded-full bg-primary ring-2 ring-background",
                  ),
            ),
          PopoverPopup(h, popover, {
            class: "w-72",
            children: () => [
              h.div.class("flex w-full flex-col gap-3").children(
                FILTER_COLUMNS.map((column) =>
                  FilterCombobox(h, {
                    key: column,
                    props: {
                      label: filterLabels[column],
                      options: filterOptions[column],
                      value: filterValues[column] ?? null,
                    },
                    onEmit: {
                      PickedOption: ({ value }) =>
                        ProductsPageMessage.PickedFilterValue({ column, value }),
                    },
                  }),
                ),
                Button(h, { size: "sm", variant: "ghost" })
                  .class("self-end")
                  .disabled(!filtered)
                  .on("click", ProductsPageMessage.ClickedClearFilters())
                  .children(Icon(h, Cancel01Icon), "Clear filters"),
              ),
            ],
          }),
        ),
    });

    const columnMenu = Menu(h, {
      key: "columns",
      props: {
        open: model.columnsOpen,
        align: "end",
        items: menuColumns.map(([value, label]) => ({ value, label, checked: visible(value) })),
      },
      onEmit: {
        RequestedOpen: () => ProductsPageMessage.RequestedOpenColumns(),
        RequestedClose: () => ProductsPageMessage.RequestedCloseColumns(),
        Picked: ({ value, checked }) =>
          ProductsPageMessage.PickedColumn({ column: value, shown: checked === true }),
        Highlighted: noop,
        RequestedQuery: noop,
        Settled: noop,
      },
      view: (menu) =>
        h.div(
          menu
            .trigger({
              element: Button(h, { size: "icon-sm", variant: "outline" }).attr(
                "aria-label",
                "Toggle columns",
              ),
            })
            .children(Icon(h, ColumnsThreeCogIcon)),
          MenuPopup(h, menu, {
            children: [
              MenuGroup(h, menu, { group: "columns" }).children(
                MenuGroupLabel(h, menu, { group: "columns" }).children("Toggle columns"),
              ),
              MenuSeparator(h, menu),
              ...menuColumns.map(([value, label]) =>
                MenuCheckboxItem(h, menu, {
                  children: [label],
                  value,
                }).key(value),
              ),
            ],
          }),
        ),
    });

    return PageLayout(h).children(
      h.reads.panel &&
        PageSearchShortcut(h, {
          key: "search-shortcut",
          onEmit: { PressedSlash: () => ProductsPageMessage.PressedSlash() },
        }),
      PageToolbar(h).children(
        PageHeading(h).class("me-2 shrink-0").children("Products"),
        search,
        filterMenu,
        columnMenu,
        manageStock &&
          Button(h, {
            element: h.a.attr("href", AppRoute.print(AppRoute.NewProduct())),
            size: "sm",
          }).children(Icon(h, Add01Icon), "Add product"),
      ),
      viewReports && StockTiles(h, { props: { context } }),
      ListView(h, {
        initial,
        loading,
        onNext: ProductsPageMessage.ClickedNextPage(),
        onPrevious: ProductsPageMessage.ClickedPreviousPage(),
        page: view.page,
        pageSize: view.size,
        total,
        table: {
          columns,
          rows,
          rowKey: (row) => row.id,
          sort: { key: view.sort, direction: view.desc ? "desc" : "asc" },
          onSort: (key) => ProductsPageMessage.ClickedSort({ key }),
          onRowClick: (row) => ProductsPageMessage.ClickedProductRow({ id: row.id }),
          onRowIntent: (row) => ProductsPageMessage.HoveredProductRow({ id: row.id }),
        },
      }),
    );
  },
});

export const ProductsPage = Html.component({
  name: "ProductsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Products"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { stockPolicy: StockPolicyProvider },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ProductsPageBody(h, {
      key: "body",
      props: { route: h.props.route, context: insightsContextOf(h.reads.stockPolicy) },
    }),
});
