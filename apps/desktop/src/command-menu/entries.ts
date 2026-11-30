import {
  Add01Icon,
  HomeIcon,
  Invoice01Icon,
  PackageAddIcon,
  PackageIcon,
  PencilEdit02Icon,
  PlusSignCircleIcon,
  SettingsIcon,
  ShoppingBasket01Icon,
  ShoppingCartAdd01Icon,
  SunMoonIcon,
  TagIcon,
  TagsIcon,
  UserMultipleIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import type { Invoice, Product, StaffPermission, StaffState } from "@store/contracts";
import { permits } from "@store/contracts";
import * as Schema from "effect/Schema";

import type { IconData } from "@/components/Icon";
import { RecentProduct } from "@/domain/RecentProduct";
import { newSaleShortcut } from "@/host/new-sale-shortcut";
import { AppRoute } from "@/routes";

export const PRODUCT_LIMIT = 30;
const ALL_PRODUCT_LIMIT = 8;
const ALL_INVOICE_LIMIT = 5;
const INVOICE_LIMIT = 30;
export const INVOICE_WINDOW = 200;
const SUGGESTED_ACTION_IDS = ["new-sale", "add-product", "go-products", "go-invoices"];

export const Scope = Schema.Literals(["all", "products", "invoices", "actions"]);
export type Scope = typeof Scope.Type;

export const SCOPES: ReadonlyArray<{ readonly value: Scope; readonly label: string }> = [
  { value: "all", label: "All" },
  { value: "products", label: "Products" },
  { value: "invoices", label: "Invoices" },
  { value: "actions", label: "Actions" },
];

export const PLACEHOLDERS = {
  all: "Search products, invoices, and actions…",
  products: "Search products…",
  invoices: "Search invoices by number or customer…",
  actions: "Search actions…",
} satisfies Record<Scope, string>;

export type ActionTarget =
  | { readonly _tag: "Go"; readonly route: AppRoute }
  | { readonly _tag: "StartSale" }
  | { readonly _tag: "ToggleTheme" }
  | { readonly _tag: "OpenProduct"; readonly target: RecentProduct }
  | { readonly _tag: "AddToSale"; readonly target: RecentProduct }
  | { readonly _tag: "AddStock"; readonly target: RecentProduct }
  | { readonly _tag: "EditProduct"; readonly target: RecentProduct };

export type ActionEntry = {
  readonly kind: "action";
  readonly id: string;
  readonly label: string;
  readonly keywords: string;
  readonly icon: IconData;
  readonly shortcut?: string;
  readonly permission?: StaffPermission;
  readonly target: ActionTarget;
};

export type Entry =
  | { readonly kind: "product"; readonly id: string; readonly product: Product }
  | { readonly kind: "recent"; readonly id: string; readonly recent: RecentProduct }
  | { readonly kind: "invoice"; readonly id: string; readonly invoice: Invoice }
  | ActionEntry;

export type EntryGroup = { readonly value: string; readonly items: ReadonlyArray<Entry> };

export const productTargetOf = (product: Product): RecentProduct => ({
  id: product.id,
  name: product.name,
  strength: product.strength,
  categoryName: product.category.name,
});

export const entryTarget = (entry: Entry | undefined): RecentProduct | undefined => {
  if (entry?.kind === "product") return productTargetOf(entry.product);
  if (entry?.kind === "recent") return entry.recent;
  return undefined;
};

export const productLabel = (target: RecentProduct) =>
  target.strength ? `${target.name} ${target.strength}` : target.name;

export const entryLabel = (entry: Entry): string => {
  switch (entry.kind) {
    case "product":
      return entry.product.name;
    case "recent":
      return entry.recent.name;
    case "invoice":
      return String(entry.invoice.invoiceNumber);
    case "action":
      return entry.label;
  }
};

const go = (route: AppRoute): ActionTarget => ({ _tag: "Go", route });

export const rootActions = (theme: "dark" | "light"): ReadonlyArray<ActionEntry> => [
  {
    kind: "action",
    id: "new-sale",
    label: "New sale",
    keywords: "invoice sell checkout bill",
    icon: PlusSignCircleIcon,
    shortcut: newSaleShortcut.label,
    target: { _tag: "StartSale" },
  },
  {
    kind: "action",
    id: "add-product",
    permission: "manageStock",
    label: "Add product",
    keywords: "new create product",
    icon: Add01Icon,
    target: go(AppRoute.NewProduct()),
  },
  {
    kind: "action",
    id: "new-purchase-order",
    permission: "manageStock",
    label: "New purchase order",
    keywords: "supplier buy restock order draft purchase",
    icon: ShoppingBasket01Icon,
    target: go(AppRoute.Purchases({ search: { new: true } })),
  },
  {
    kind: "action",
    id: "go-home",
    permission: "viewReports",
    label: "Go to Home",
    keywords: "dashboard overview",
    icon: HomeIcon,
    target: go(AppRoute.Home()),
  },
  {
    kind: "action",
    id: "go-products",
    label: "Go to Products",
    keywords: "catalog inventory",
    icon: TagIcon,
    target: go(AppRoute.Products()),
  },
  {
    kind: "action",
    id: "go-categories",
    permission: "manageStock",
    label: "Go to Categories",
    keywords: "category groups",
    icon: TagsIcon,
    target: go(AppRoute.Categories()),
  },
  {
    kind: "action",
    id: "go-purchases",
    permission: "manageStock",
    label: "Go to Purchases",
    keywords: "purchase orders supplier deliveries",
    icon: ShoppingBasket01Icon,
    target: go(AppRoute.Purchases()),
  },
  {
    kind: "action",
    id: "go-suppliers",
    permission: "manageStock",
    label: "Suppliers",
    keywords: "go to suppliers wholesaler distributor vendor",
    icon: UserMultipleIcon,
    target: go(AppRoute.Suppliers()),
  },
  {
    kind: "action",
    id: "go-restock",
    permission: "manageStock",
    label: "Go to Restock",
    keywords: "reorder order low stock",
    icon: PackageIcon,
    target: go(AppRoute.Restock()),
  },
  {
    kind: "action",
    id: "go-invoices",
    label: "Go to Invoices",
    keywords: "sales history receipts",
    icon: Invoice01Icon,
    target: go(AppRoute.Invoices()),
  },
  {
    kind: "action",
    id: "go-settings",
    permission: "manageShop",
    label: "Go to Settings",
    keywords: "preferences account organization",
    icon: SettingsIcon,
    target: go(AppRoute.Settings()),
  },
  {
    kind: "action",
    id: "toggle-theme",
    label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
    keywords: "toggle theme appearance dark light mode",
    icon: SunMoonIcon,
    target: { _tag: "ToggleTheme" },
  },
];

export const productPageActions = (target: RecentProduct): ReadonlyArray<ActionEntry> => [
  {
    kind: "action",
    id: "product-open",
    label: "Open product",
    keywords: "view details",
    icon: ViewIcon,
    shortcut: "Enter",
    target: { _tag: "OpenProduct", target },
  },
  {
    kind: "action",
    id: "product-add-to-sale",
    label: "Add to sale",
    keywords: "sell invoice cart",
    icon: ShoppingCartAdd01Icon,
    shortcut: "Ctrl+Enter",
    target: { _tag: "AddToSale", target },
  },
  {
    kind: "action",
    id: "product-add-stock",
    permission: "manageStock",
    label: "Add stock",
    keywords: "batch receive restock",
    icon: PackageAddIcon,
    target: { _tag: "AddStock", target },
  },
  {
    kind: "action",
    id: "product-edit",
    permission: "manageStock",
    label: "Edit product",
    keywords: "change update price",
    icon: PencilEdit02Icon,
    target: { _tag: "EditProduct", target },
  },
];

export const allowed = (
  staff: StaffState,
  actions: ReadonlyArray<ActionEntry>,
): ReadonlyArray<ActionEntry> =>
  actions.filter((action) => action.permission === undefined || permits(staff, action.permission));

const tokensOf = (query: string) => query.toLowerCase().split(/\s+/u).filter(Boolean);

const matchesAction = (action: ActionEntry, tokens: ReadonlyArray<string>) => {
  const haystack = `${action.label} ${action.keywords}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
};

const matchInvoices = (invoices: ReadonlyArray<Invoice>, query: string, limit: number) => {
  const trimmed = query.trim().toLowerCase();
  if (trimmed === "") return invoices.slice(0, limit);
  const number = trimmed.replace(/^#/u, "").replace(/^0+(?=\d)/u, "");
  const numeric = /^\d+$/u.test(number);
  const matches = invoices.filter((invoice) =>
    numeric
      ? String(invoice.invoiceNumber).startsWith(number)
      : (invoice.customerName ?? "").toLowerCase().includes(trimmed),
  );
  return matches.slice(0, limit);
};

export const searchesProducts = (scope: Scope, trimmed: string) =>
  scope === "products" || (scope === "all" && trimmed !== "");

export const searchesInvoices = (scope: Scope, trimmed: string) =>
  scope === "invoices" || (scope === "all" && trimmed !== "");

export const pageGroups = (
  actions: ReadonlyArray<ActionEntry>,
  query: string,
): ReadonlyArray<EntryGroup> => {
  const tokens = tokensOf(query);
  return [{ value: "Actions", items: actions.filter((action) => matchesAction(action, tokens)) }];
};

export const rootGroups = (input: {
  readonly scope: Scope;
  readonly trimmed: string;
  readonly products: ReadonlyArray<Product>;
  readonly recents: ReadonlyArray<RecentProduct>;
  readonly invoices: ReadonlyArray<Invoice>;
  readonly actions: ReadonlyArray<ActionEntry>;
}): ReadonlyArray<EntryGroup> => {
  const { scope, trimmed, products, recents, invoices, actions } = input;
  const tokens = tokensOf(trimmed);
  const productEntries = (limit: number): ReadonlyArray<Entry> =>
    products.slice(0, limit).map((product) => ({ kind: "product", id: product.id, product }));
  const recentEntries: ReadonlyArray<Entry> = recents.map((recent) => ({
    kind: "recent",
    id: `recent:${recent.id}`,
    recent,
  }));
  const invoiceEntries = (limit: number): ReadonlyArray<Entry> =>
    matchInvoices(invoices, trimmed, limit).map((invoice) => ({
      kind: "invoice",
      id: invoice.id,
      invoice,
    }));
  const actionEntries = actions.filter((action) => matchesAction(action, tokens));

  const groups: ReadonlyArray<EntryGroup> =
    scope === "all"
      ? trimmed === ""
        ? [
            { value: "Recent", items: recentEntries },
            {
              value: "Suggested",
              items: actions.filter((action) => SUGGESTED_ACTION_IDS.includes(action.id)),
            },
          ]
        : [
            { value: "Products", items: productEntries(ALL_PRODUCT_LIMIT) },
            { value: "Invoices", items: invoiceEntries(ALL_INVOICE_LIMIT) },
            { value: "Actions", items: actionEntries },
          ]
      : scope === "products"
        ? trimmed === ""
          ? [
              { value: "Recent", items: recentEntries },
              {
                value: "Products",
                items: productEntries(PRODUCT_LIMIT).filter(
                  (entry) => !recents.some((recent) => recent.id === entry.id),
                ),
              },
            ]
          : [{ value: "Products", items: productEntries(PRODUCT_LIMIT) }]
        : scope === "invoices"
          ? [
              {
                value: trimmed === "" ? "Latest invoices" : "Invoices",
                items: invoiceEntries(INVOICE_LIMIT),
              },
            ]
          : [{ value: "Actions", items: actionEntries }];
  return groups.filter((group) => group.items.length > 0);
};

export const emptyMessage = (scope: Scope, trimmed: string, inProductPage: boolean): string =>
  inProductPage
    ? "No matching actions."
    : trimmed === ""
      ? scope === "invoices"
        ? "No invoices yet."
        : "Type to search products."
      : scope === "invoices"
        ? "No invoices found."
        : scope === "actions"
          ? "No actions found."
          : "No results found.";
