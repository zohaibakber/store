import { permits, StaffState } from "@store/contracts";
import * as Schema from "effect/Schema";
import { Router } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  CategoriesPage,
  EditProductPage,
  HomePage,
  InvoicePage,
  InvoicesPage,
  NewInvoicePage,
  NewProductPage,
  ProductPage,
  ProductsPage,
  PurchasePage,
  PurchasesPage,
  RestockPage,
  SettingsPage,
  SettingsSectionPage,
  SuppliersPage,
} from "@/pages/lazy";
import { MovementsCard } from "@/products/MovementsCard";
import { AppRoute } from "@/routes";
import { routePermission } from "@/staff/access";

export const RoutePrefetcher = Html.component({
  name: "RoutePrefetcher",
  props: Schema.Struct({ staff: StaffState, ready: Schema.Array(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  subscriptions: ({ props: { staff, ready } }) => {
    // A prefetch walk builds the initial view. Skip that work for default
    // lists already watched by the workspace, but still walk filtered URLs.
    const allow = <R extends AppRoute, P>(route: R, build: (allowed: R) => ReadonlyArray<P>) =>
      permits(staff, routePermission(route)) && !ready.includes(AppRoute.print(route))
        ? build(route)
        : [];
    return [
      Router.prefetch(AppRoute, {
        Home: (route) => allow(route, (r) => [Router.page(HomePage, { route: r })]),
        Categories: (route) => allow(route, (r) => [Router.page(CategoriesPage, { route: r })]),
        Suppliers: (route) => allow(route, (r) => [Router.page(SuppliersPage, { route: r })]),
        Restock: (route) => allow(route, (r) => [Router.page(RestockPage, { route: r })]),
        Products: (route) => allow(route, (r) => [Router.page(ProductsPage, { route: r })]),
        NewProduct: (route) => allow(route, (r) => [Router.page(NewProductPage, { route: r })]),
        Product: (route) =>
          allow(route, (r) => [
            Router.page(ProductPage, { route: r }),
            Router.page(MovementsCard, { productId: r.params.productId }),
          ]),
        EditProduct: (route) => allow(route, (r) => [Router.page(EditProductPage, { route: r })]),
        Invoices: (route) => allow(route, (r) => [Router.page(InvoicesPage, { route: r })]),
        Invoice: (route) => allow(route, (r) => [Router.page(InvoicePage, { route: r })]),
        Purchases: (route) => allow(route, (r) => [Router.page(PurchasesPage, { route: r })]),
        Purchase: (route) => allow(route, (r) => [Router.page(PurchasePage, { route: r })]),
        NewInvoice: (route) => allow(route, (r) => [Router.page(NewInvoicePage, { route: r })]),
        Settings: (route) => allow(route, (r) => [Router.page(SettingsPage, { route: r })]),
        SettingsSection: (route) =>
          allow(route, (r) => [Router.page(SettingsSectionPage, { route: r })]),
        SignIn: () => [],
        KitGallery: () => [],
        NotFound: () => [],
      }),
    ];
  },
  view: (h) => h.span.class("hidden"),
});
