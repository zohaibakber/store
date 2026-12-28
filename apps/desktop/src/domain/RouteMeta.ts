import { AppRoute } from "@/routes";
import { settingsTitle } from "@/settings/sections";

export const titleOf = (route: AppRoute): string =>
  AppRoute.match(route, {
    Home: () => "Home",
    SignIn: () => "Tabaaq",
    NotFound: () => "Home",
    Categories: () => "Categories",
    Suppliers: () => "Suppliers",
    Restock: () => "Restock",
    Products: () => "Products",
    NewProduct: () => "Add product",
    Product: () => "Product",
    EditProduct: () => "Edit product",
    Invoices: () => "Invoices",
    NewInvoice: () => "New sale",
    Invoice: () => "Invoice",
    Purchases: () => "Purchases",
    Purchase: () => "Order",
    Settings: () => "Settings",
    SettingsSection: ({ params }) => settingsTitle(params.section),
  });
