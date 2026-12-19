import { InsightsContext, permits, StaffState } from "@store/contracts";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { insightsContextOf } from "@/domain/InsightsContext";
import { canonicalIds } from "@/domain/ReplicaRead";
import { RECENT_INVOICE_LIMIT, RESTOCK_PAGE_SIZE } from "@/insights/presentation";
import { invoicePagePayload } from "@/inventory/invoice-list";
import { PRODUCT_LIST_FACETS, productPagePayload } from "@/inventory/product-list";
import { invoiceList } from "@/invoices/list";
import { preloadWorkspacePages } from "@/pages/lazy";
import { requestOf, viewOf } from "@/products/ProductListView";
import { DEFAULT_PURCHASE_ORDER_TAB, purchaseOrderList } from "@/purchases/order-list";
import { Categories } from "@/queries/Categories";
import { CategoryProductCounts } from "@/queries/CategoryProductCounts";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { InvoiceCount } from "@/queries/InvoiceCount";
import { InvoiceHistory } from "@/queries/InvoiceHistory";
import { InvoicePage } from "@/queries/InvoicePage";
import { ProductInsightsBatch } from "@/queries/ProductInsightsBatch";
import { ProductPage } from "@/queries/ProductPage";
import { ProductSummary } from "@/queries/ProductSummary";
import { PurchaseOrderCount } from "@/queries/PurchaseOrderCount";
import { PurchaseOrderPage } from "@/queries/PurchaseOrderPage";
import { RestockPage } from "@/queries/RestockPage";
import { Suppliers } from "@/queries/Suppliers";
import { AppRoute } from "@/routes";
import { routePermission } from "@/staff/access";
import { RoutePrefetcher } from "@/workspace/RoutePrefetcher";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { WorkspaceOutlet } from "@/workspace/WorkspaceOutlet";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const DEFAULT_PRODUCTS_REQUEST = productPagePayload(requestOf(viewOf({})));
const DEFAULT_INVOICES_REQUEST = invoicePagePayload({
  filters: { customer: undefined },
  ...invoiceList.requestPage(invoiceList.viewOf({})),
});
const DEFAULT_PURCHASES_REQUEST = {
  filters: { tab: DEFAULT_PURCHASE_ORDER_TAB },
  ...purchaseOrderList.requestPage(purchaseOrderList.viewOf({})),
};

const defaultRestockArgs = (context: InsightsContext) => ({
  context,
  request: {
    filters: { view: "action" as const, search: undefined },
    cursor: null,
    limit: RESTOCK_PAGE_SIZE,
  },
});

const Message = UiSchema.TaggedEnum({ PreloadedPages: {} });
const preload = Command.make("PreloadWorkspacePages", {}, () => preloadWorkspacePages);
const allowed = (staff: Option.Option<StaffState>, route: AppRoute) =>
  Option.exists(staff, (current) => permits(current, routePermission(route)));

// Keep only the default lists watched. Effect UI shares their entries with the
// pages and refreshes them through the workspace's ordinary tag invalidations.
export const WorkspaceWarmer = Html.component({
  name: "WorkspaceWarmer",
  model: Schema.Struct({ preloaded: Schema.Boolean }),
  message: Message,
  reads: { status: WorkspaceStatus, policy: StockPolicyProvider },
  restore: false,
  queries: {
    categories: {
      query: Categories,
      args: ({ reads }) => (allowed(reads.status.staff, AppRoute.Categories()) ? {} : undefined),
    },
    counts: {
      query: CategoryProductCounts,
      args: ({ reads }) => (allowed(reads.status.staff, AppRoute.Categories()) ? {} : undefined),
    },
    products: {
      query: ProductPage,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Products()) ? DEFAULT_PRODUCTS_REQUEST : undefined,
    },
    facets: {
      query: ProductSummary,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Products())
          ? { filters: {}, distinct: PRODUCT_LIST_FACETS }
          : undefined,
    },
    suppliers: {
      query: Suppliers,
      args: ({ reads }) => (allowed(reads.status.staff, AppRoute.Suppliers()) ? {} : undefined),
    },
    restock: {
      query: RestockPage,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Restock())
          ? defaultRestockArgs(insightsContextOf(reads.policy))
          : undefined,
    },
    summary: {
      query: InsightsSummary,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Home())
          ? { context: insightsContextOf(reads.policy) }
          : undefined,
    },
    total: {
      query: ProductSummary,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Home()) ? { filters: {}, distinct: [] } : undefined,
    },
    recent: {
      query: InvoiceHistory,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Home())
          ? { pageSize: RECENT_INVOICE_LIMIT }
          : undefined,
    },
    invoices: {
      query: InvoicePage,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Invoices()) ? DEFAULT_INVOICES_REQUEST : undefined,
    },
    invoiceCount: {
      query: InvoiceCount,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Invoices()) ? { filters: {} } : undefined,
    },
    purchases: {
      query: PurchaseOrderPage,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Purchases()) ? DEFAULT_PURCHASES_REQUEST : undefined,
    },

    orderCounts: {
      queryMany: PurchaseOrderCount,
      args: ({ reads }) =>
        allowed(reads.status.staff, AppRoute.Purchases())
          ? ([
              { filters: { tab: "open" } },
              { filters: { tab: "closed" } },
              { filters: { tab: "drafts" } },
            ] as const)
          : [],
    },
    insights: {
      query: ProductInsightsBatch,
      args: ({ reads, queries }) =>
        AsyncResult.isSuccess(queries.products) && queries.products.value.length > 0
          ? {
              ids: canonicalIds(queries.products.value.map((row) => row.id)),
              context: insightsContextOf(reads.policy),
            }
          : undefined,
    },
  },
}).make({
  init: ($) =>
    $.set({ preloaded: false }).run(preload.make().pipe(Command.as(Message.PreloadedPages()))),
  update: ($) => $.evolve({ preloaded: true }),
  view: (h, model) => {
    const { staff } = h.reads.status;

    const q = h.queries;
    const lists = [
      [AppRoute.Home(), q.total, q.summary, q.recent],
      [AppRoute.Products(), q.products, q.facets, q.categories],
      [AppRoute.Categories(), q.categories, q.counts],
      [AppRoute.Suppliers(), q.suppliers],
      [AppRoute.Restock(), q.summary, q.restock],
      [AppRoute.Invoices(), q.invoices, q.invoiceCount],
      [AppRoute.Purchases(), q.purchases, q.suppliers],
    ] as const;
    const ready = !model.preloaded
      ? []
      : lists.flatMap(([route, ...results]) =>
          results.every((result) => result._tag === "Success") ? [AppRoute.print(route)] : [],
        );
    return h.div
      .class("contents")
      .children(
        Option.isSome(staff) &&
          RoutePrefetcher(h, { key: "prefetch", props: { staff: staff.value, ready } }),
        WorkspaceOutlet(h, { key: "outlet", props: { ready } }),
      );
  },
});
