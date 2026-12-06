import {
  InvoiceId,
  ProductId,
  PurchaseOrderId,
  RESTOCK_VIEWS,
  SALES_RANGE_DAYS,
} from "@store/contracts";
import { PURCHASE_ORDER_TABS } from "@store/contracts/replica";
import * as Schema from "effect/Schema";
import { Route } from "effect/ui";

import { ListSearchText } from "@/inventory/list-request";
import { invoiceList } from "@/invoices/list";
import { lenientSearchParam } from "@/lib/search-param";
import { productList } from "@/products/list";
import { purchaseOrderList } from "@/purchases/order-list";

export const AppRoute = Route.union({
  Home: Route.make("/", {
    search: { range: lenientSearchParam(Schema.Literals(SALES_RANGE_DAYS)) },
  }),
  SignIn: Route.make("/sign-in"),
  Categories: Route.make("/categories"),
  Suppliers: Route.make("/suppliers"),
  Restock: Route.make("/restock", {
    search: { view: lenientSearchParam(Schema.Literals(RESTOCK_VIEWS)) },
  }),
  Products: Route.make("/products", {
    search: {
      ...productList.searchFields,
      category: lenientSearchParam(ListSearchText),
      aisle: lenientSearchParam(ListSearchText),
      composition: lenientSearchParam(ListSearchText),
      strength: lenientSearchParam(ListSearchText),
    },
  }),
  NewProduct: Route.make("/products/new"),
  Product: Route.make("/products/:productId", {
    params: { productId: ProductId },
    search: { addStock: lenientSearchParam(Schema.Boolean) },
  }),
  EditProduct: Route.make("/products/:productId/edit", { params: { productId: ProductId } }),
  Invoices: Route.make("/invoices", { search: invoiceList.searchFields }),
  NewInvoice: Route.make("/invoices/new", {
    search: { add: lenientSearchParam(ProductId) },
  }),
  Invoice: Route.make("/invoices/:invoiceId", { params: { invoiceId: InvoiceId } }),
  Purchases: Route.make("/purchases", {
    search: {
      tab: lenientSearchParam(Schema.Literals(PURCHASE_ORDER_TABS)),
      new: lenientSearchParam(Schema.Boolean),
      ...purchaseOrderList.searchFields,
    },
  }),
  Purchase: Route.make("/purchases/:orderId", {
    params: { orderId: PurchaseOrderId },
    search: { receive: lenientSearchParam(Schema.Boolean) },
  }),
  Settings: Route.make("/settings"),
  SettingsSection: Route.make("/settings/:section", { params: { section: Schema.String } }),
  KitGallery: Route.make("/dev/kit"),
  NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;

export const appPathOf = (route: AppRoute): string =>
  AppRoute.printPath(route).slice(AppRoute.base().length);
