import { Search01Icon } from "@hugeicons/core-free-icons";
import { formatInvoiceNumber, InvoiceId, type Invoice } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { nextSort, type DataTableColumn, type SortState } from "@/components/DataTable";
import { Icon } from "@/components/Icon";
import { ListView } from "@/components/ListView";
import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import { titleOf } from "@/domain/RouteMeta";
import { invoiceFiltersPayload, invoicePagePayload } from "@/inventory/invoice-list";
import { invoiceList, type InvoiceListView } from "@/invoices/list";
import { NewSaleLink } from "@/invoices/NewSaleLink";
import { formatNumber } from "@/lib/format";
import { formatDateTime, formatInvoiceTime } from "@/lib/format-date";
import { InvoiceCount } from "@/queries/InvoiceCount";
import { InvoicePage as InvoicePageQuery } from "@/queries/InvoicePage";
import { AppRoute } from "@/routes";
import { ClockProvider } from "@/shell/ClockProvider";
import { PrefetchHref } from "@/shell/PrefetchRoute";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";

const InvoicesRoute = AppRoute.subset(["Invoices"]);
type InvoicesRoute = typeof InvoicesRoute.Type;

const InvoicesPageMessage = UiSchema.TaggedEnum({
  UpdatedInvoiceSearch: { text: Schema.String },
  ClickedSortColumn: { key: Schema.String },
  ClickedPreviousPage: {},
  ClickedNextPage: {},
  ClickedInvoiceRow: { invoiceId: InvoiceId },
  HoveredInvoiceRow: { invoiceId: InvoiceId },
});
type InvoicesPageMessage = typeof InvoicesPageMessage.Type;

const viewOf = (route: InvoicesRoute): InvoiceListView => invoiceList.viewOf(route.search);

const requestOf = (view: InvoiceListView) =>
  invoicePagePayload({
    filters: { customer: view.q },
    ...invoiceList.requestPage(view),
  });

const sortOf = (view: InvoiceListView): SortState => ({
  key: view.sort,
  direction: view.desc ? "desc" : "asc",
});

const columnsOf = (h: Html.H<InvoicesPageMessage>, now: number) => {
  const columns: ReadonlyArray<DataTableColumn<InvoicesPageMessage, Invoice>> = [
    {
      key: "invoiceNumber",
      title: "Invoice",
      sortable: true,
      cell: (invoice) =>
        h.a
          .attr("href", AppRoute.print(AppRoute.Invoice({ params: { invoiceId: invoice.id } })))
          .class("font-medium tabular-nums hover:underline")
          .children(`#${formatInvoiceNumber(invoice.invoiceNumber)}`),
    },
    {
      key: "createdAt",
      title: "Created",
      sortable: true,
      cell: (invoice) =>
        h.span
          .class("text-muted-foreground tabular-nums")
          .attr("title", formatDateTime(invoice.createdAt))
          .children(formatInvoiceTime(invoice.createdAt, now)),
    },
    {
      key: "customer",
      title: "Customer",
      cell: (invoice) =>
        h.span
          .class(
            "block max-w-120 truncate",
            invoice.customerName === null && "text-muted-foreground",
          )
          .attr("title", invoice.customerName ?? undefined)
          .children(invoice.customerName ?? "Walk-in customer"),
    },
    {
      key: "items",
      title: "Items",
      align: "end",
      cell: (invoice) => formatNumber(invoice.items.length),
    },
    {
      key: "total",
      title: "Total",
      align: "end",
      cell: (invoice) => h.span.class("font-medium").children(formatPrice(invoice.total)),
    },
  ];
  return columns;
};

export const InvoicesPage = Html.component({
  name: "InvoicesPage",
  props: Schema.Struct({ route: InvoicesRoute }),
  model: Schema.Null,
  message: InvoicesPageMessage,
  reads: { clock: ClockProvider },
  queries: {
    invoices: {
      query: InvoicePageQuery,
      restore: false,
      args: ({ props }) => requestOf(viewOf(props.route)),
    },
    count: {
      query: InvoiceCount,
      restore: false,
      args: ({ props }) => ({
        filters: invoiceFiltersPayload({ customer: viewOf(props.route).q }),
      }),
    },
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const view = viewOf($.props.route);
    const show = (next: InvoiceListView, history: "replace" | "push" = "replace") =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, invoiceList.searchOf(next), { history }).pipe(
          Command.asNoop,
        ),
      );
    return InvoicesPageMessage.match(message, {
      UpdatedInvoiceSearch: ({ text }) => show({ ...view, q: text, page: 0 }),
      ClickedSortColumn: ({ key }) => {
        const next = nextSort(sortOf(view), key);
        const { defaults } = invoiceList;
        return show({
          ...view,
          page: 0,
          sort: next !== undefined && invoiceList.isSort(next.key) ? next.key : defaults.sort,
          desc: next === undefined ? defaults.desc : next.direction === "desc",
        });
      },
      ClickedPreviousPage: () => show({ ...view, page: Math.max(0, view.page - 1) }, "push"),
      ClickedNextPage: () => show({ ...view, page: view.page + 1 }, "push"),
      ClickedInvoiceRow: ({ invoiceId }) =>
        $.run(
          Router.push(AppRoute, AppRoute.Invoice({ params: { invoiceId } })).pipe(Command.asNoop),
        ),
      HoveredInvoiceRow: ({ invoiceId }) =>
        $.run(
          PrefetchHref.make({
            href: AppRoute.print(AppRoute.Invoice({ params: { invoiceId } })),
          }),
        ),
    });
  },
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h) => {
    const view = viewOf(h.props.route);
    const rows = AsyncResult.getOrElse(h.queries.invoices, (): ReadonlyArray<Invoice> => []);
    const total = AsyncResult.getOrElse(h.queries.count, () => 0);
    return PageLayout(h).children(
      PageToolbar(h).children(
        PageHeading(h).class("me-2 shrink-0").children("Invoices"),
        h.div.class("me-auto w-72 max-w-full").children(
          InputGroup(h).children(
            InputGroupAddon(h, { align: "inline-start" }).children(Icon(h, Search01Icon)),
            InputGroupInput(h, {
              props: { value: view.q ?? "" },
              onUpdate: ({ value }) => InvoicesPageMessage.UpdatedInvoiceSearch({ text: value }),
              element: h.input
                .attr("placeholder", "Search invoices")
                .attr("aria-label", "Search invoices"),
            }),
          ),
        ),
        NewSaleLink(h),
      ),
      ListView(h, {
        table: {
          columns: columnsOf(h, h.reads.clock.now),
          rows,
          rowKey: (invoice) => invoice.id,
          sort: sortOf(view),
          onSort: (key) => InvoicesPageMessage.ClickedSortColumn({ key }),
          onRowClick: (invoice) => InvoicesPageMessage.ClickedInvoiceRow({ invoiceId: invoice.id }),
          onRowIntent: (invoice) =>
            InvoicesPageMessage.HoveredInvoiceRow({ invoiceId: invoice.id }),
          empty: view.q ? "No invoices match your search." : "No invoices yet.",
        },
        page: view.page,
        pageSize: view.size,
        total,
        initial: !AsyncResult.isSuccess(h.queries.invoices),
        loading: AsyncResult.isWaiting(h.queries.invoices),
        onPrevious: InvoicesPageMessage.ClickedPreviousPage(),
        onNext: InvoicesPageMessage.ClickedNextPage(),
      }),
    );
  },
});
