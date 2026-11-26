import { settingsBreadcrumb } from "@/components/settings/sections";
import { AppRoute } from "@/routes";

export interface Crumb {
  readonly label: string;
  readonly route: AppRoute;
}

const crumb = (label: string, route: AppRoute): Crumb => ({ label, route });

const HOME = crumb("Home", AppRoute.Home());
const PRODUCTS = crumb("Products", AppRoute.Products());
const INVOICES = crumb("Invoices", AppRoute.Invoices());
const PURCHASES = crumb("Purchases", AppRoute.Purchases());
const SETTINGS = crumb("Settings", AppRoute.Settings());

const under = (parent: Crumb, label: string, route: AppRoute): ReadonlyArray<Crumb> => [
  HOME,
  parent,
  crumb(label, route),
];

export const breadcrumbsOf = (route: AppRoute): ReadonlyArray<Crumb> =>
  AppRoute.match(route, {
    Home: () => [HOME],
    SignIn: () => [],
    NotFound: () => [HOME],
    KitGallery: () => [HOME],
    Categories: (current) => [HOME, crumb("Categories", current)],
    Suppliers: (current) => [HOME, crumb("Suppliers", current)],
    Restock: (current) => [HOME, crumb("Restock", current)],
    Products: () => [HOME, PRODUCTS],
    NewProduct: (current) => under(PRODUCTS, "Add product", current),
    Product: (current) => under(PRODUCTS, "Product", current),
    EditProduct: (current) => under(PRODUCTS, "Edit product", current),
    Invoices: () => [HOME, INVOICES],
    NewInvoice: (current) => under(INVOICES, "New sale", current),
    Invoice: (current) => under(INVOICES, "Invoice", current),
    Purchases: () => [HOME, PURCHASES],
    Purchase: (current) => under(PURCHASES, "Order", current),
    Settings: () => [HOME, SETTINGS],
    SettingsSection: (current) =>
      under(SETTINGS, settingsBreadcrumb(current.params.section), current),
  });

export const titleOf = (route: AppRoute): string => breadcrumbsOf(route).at(-1)?.label ?? "Tabaaq";
