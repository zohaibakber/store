import { permits, StaffState } from "@store/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  CategoriesPage,
  EditProductPage,
  HomePage,
  InvoicePage,
  InvoicesPage,
  NewProductPage,
  ProductPage,
  ProductsPage,
  PurchasePage,
  PurchasesPage,
  RestockPage,
  SuppliersPage,
} from "@/pages/lazy";
import { AppRoute } from "@/routes";
import { routePermission } from "@/staff/access";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const RoutePrefetcherMessage = UiSchema.TaggedEnum({
  ChangedStaff: { staff: Schema.Option(StaffState) },
});

export const RoutePrefetcher = Html.component({
  name: "RoutePrefetcher",
  model: Schema.Struct({ staff: Schema.Option(StaffState) }),
  message: RoutePrefetcherMessage,
  reads: {
    status: {
      provider: WorkspaceStatus,
      onChange: ({ staff }) => RoutePrefetcherMessage.ChangedStaff({ staff }),
    },
  },
}).make({
  init: () => ({ staff: Option.none() }),
  update: ($, message) =>
    RoutePrefetcherMessage.match(message, {
      ChangedStaff: ({ staff }) => $.evolve({ staff }),
    }),
  subscriptions: ({ model }) => {
    const staff = Option.getOrElse(model.staff, () => ({ _tag: "disabled" }) as const);
    const allow = <R extends AppRoute, P>(route: R, build: (allowed: R) => ReadonlyArray<P>) =>
      permits(staff, routePermission(route)) ? build(route) : [];
    return [
      Router.prefetch(AppRoute, {
        Home: (route) => allow(route, (r) => [Router.page(HomePage, { route: r })]),
        Categories: (route) => allow(route, (r) => [Router.page(CategoriesPage, { route: r })]),
        Suppliers: (route) => allow(route, (r) => [Router.page(SuppliersPage, { route: r })]),
        Restock: (route) => allow(route, (r) => [Router.page(RestockPage, { route: r })]),
        Products: (route) => allow(route, (r) => [Router.page(ProductsPage, { route: r })]),
        NewProduct: (route) => allow(route, (r) => [Router.page(NewProductPage, { route: r })]),
        Product: (route) => allow(route, (r) => [Router.page(ProductPage, { route: r })]),
        EditProduct: (route) => allow(route, (r) => [Router.page(EditProductPage, { route: r })]),
        Invoices: (route) => allow(route, (r) => [Router.page(InvoicesPage, { route: r })]),
        Invoice: (route) => allow(route, (r) => [Router.page(InvoicePage, { route: r })]),
        Purchases: (route) => allow(route, (r) => [Router.page(PurchasesPage, { route: r })]),
        Purchase: (route) => allow(route, (r) => [Router.page(PurchasePage, { route: r })]),
        NewInvoice: () => [],
        Settings: () => [],
        SettingsSection: () => [],
        SignIn: () => [],
        KitGallery: () => [],
        NotFound: () => [],
      }),
    ];
  },
  view: (h) => h.span.class("hidden"),
});
