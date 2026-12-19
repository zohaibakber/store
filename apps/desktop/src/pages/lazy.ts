import * as Effect from "effect/Effect";
import { Component } from "effect/ui";

import { AppRoute } from "@/routes";

export const HomePage = Component.lazy("HomePage", () =>
  import("@/pages/HomePage").then((module) => module.HomePage),
);
export const CategoriesPage = Component.lazy("CategoriesPage", () =>
  import("@/pages/categories/CategoriesPage").then((module) => module.CategoriesPage),
);
export const SuppliersPage = Component.lazy("SuppliersPage", () =>
  import("@/pages/suppliers/SuppliersPage").then((module) => module.SuppliersPage),
);
export const RestockPage = Component.lazy("RestockPage", () =>
  import("@/pages/restock/RestockPage").then((module) => module.RestockPage),
);
export const ProductsPage = Component.lazy("ProductsPage", () =>
  import("@/pages/products/ProductsPage").then((module) => module.ProductsPage),
);
export const NewProductPage = Component.lazy("NewProductPage", () =>
  import("@/pages/products/new/NewProductPage").then((module) => module.NewProductPage),
);
export const ProductPage = Component.lazy("ProductPage", () =>
  import("@/pages/products/ProductPage").then((module) => module.ProductPage),
);
export const EditProductPage = Component.lazy("EditProductPage", () =>
  import("@/pages/products/edit/EditProductPage").then((module) => module.EditProductPage),
);
export const InvoicesPage = Component.lazy("InvoicesPage", () =>
  import("@/pages/invoices/InvoicesPage").then((module) => module.InvoicesPage),
);
export const NewInvoicePage = Component.lazy("NewInvoicePage", () =>
  import("@/pages/invoices/new/NewInvoicePage").then((module) => module.NewInvoicePage),
);
export const InvoicePage = Component.lazy("InvoicePage", () =>
  import("@/pages/invoices/InvoicePage").then((module) => module.InvoicePage),
);
export const PurchasesPage = Component.lazy("PurchasesPage", () =>
  import("@/pages/purchases/PurchasesPage").then((module) => module.PurchasesPage),
);
export const PurchasePage = Component.lazy("PurchasePage", () =>
  import("@/pages/purchases/PurchasePage").then((module) => module.PurchasePage),
);
export const SettingsPage = Component.lazy("SettingsPage", () =>
  import("@/pages/settings/SettingsPage").then((module) => module.SettingsPage),
);
export const SettingsSectionPage = Component.lazy("SettingsSectionPage", () =>
  import("@/pages/settings/SettingsSectionPage").then((module) => module.SettingsSectionPage),
);
export const SignInPage = Component.lazy("SignInPage", () =>
  import("@/pages/sign-in/SignInPage").then((module) => module.SignInPage),
);
export const NotFoundPage = Component.lazy("NotFoundPage", () =>
  import("@/pages/NotFoundPage").then((module) => module.NotFoundPage),
);
export const KitGalleryPage = Component.lazy("KitGalleryPage", () =>
  import.meta.env.DEV
    ? import("@/pages/dev/kit/KitGalleryPage").then((module) => module.KitGalleryPage)
    : import("@/pages/dev/kit/KitGalleryClosed").then((module) => module.KitGalleryPage),
);

export const preloadRoute = (route: AppRoute): Promise<void> =>
  AppRoute.match(route, {
    Home: () => HomePage.preload(),
    SignIn: () => SignInPage.preload(),
    Categories: () => CategoriesPage.preload(),
    Suppliers: () => SuppliersPage.preload(),
    Restock: () => RestockPage.preload(),
    Products: () => ProductsPage.preload(),
    NewProduct: () => NewProductPage.preload(),
    Product: () => ProductPage.preload(),
    EditProduct: () => EditProductPage.preload(),
    Invoices: () => InvoicesPage.preload(),
    NewInvoice: () => NewInvoicePage.preload(),
    Invoice: () => InvoicePage.preload(),
    Purchases: () => PurchasesPage.preload(),
    Purchase: () => PurchasePage.preload(),
    Settings: () => SettingsPage.preload(),
    SettingsSection: () => SettingsSectionPage.preload(),
    KitGallery: () => KitGalleryPage.preload(),
    NotFound: () => NotFoundPage.preload(),
  });

const PRIMARY_WORKSPACE_PAGES = [
  HomePage,
  ProductsPage,
  CategoriesPage,
  SuppliersPage,
  RestockPage,
  InvoicesPage,
  PurchasesPage,
  NewInvoicePage,
] as const;

const SECONDARY_WORKSPACE_PAGES = [
  ProductPage,
  InvoicePage,
  PurchasePage,
  NewProductPage,
  EditProductPage,
  SettingsPage,
  SettingsSectionPage,
  NotFoundPage,
] as const;

const preloadPages = (pages: ReadonlyArray<{ readonly preload: () => Promise<void> }>) =>
  Effect.forEach(pages, (page) => Effect.promise(() => page.preload()), {
    concurrency: "unbounded",
    discard: true,
  });

export const preloadWorkspacePages: Effect.Effect<void> = preloadPages(
  PRIMARY_WORKSPACE_PAGES,
).pipe(Effect.andThen(preloadPages(SECONDARY_WORKSPACE_PAGES)));
