import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowUp01Icon,
  CornerDownLeftIcon,
} from "@hugeicons/core-free-icons";
import { formatInvoiceNumber, productStock, StaffState, type Invoice } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Router, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html";
import { AutocompleteChangeReason } from "effect/ui/kit";

import {
  CommandMenuProvider,
  CommandMenuProviderRequests,
} from "@/command-menu/CommandMenuProvider";
import {
  allowed,
  emptyMessage,
  entryLabel,
  entryTarget,
  INVOICE_WINDOW,
  PLACEHOLDERS,
  PRODUCT_LIMIT,
  productLabel,
  productPageActions,
  pageGroups,
  rootActions,
  rootGroups,
  Scope,
  SCOPES,
  searchesInvoices,
  searchesProducts,
  type ActionEntry,
  type Entry,
  type EntryGroup,
} from "@/command-menu/entries";
import { Icon } from "@/components/Icon";
import { RecentProduct, recentProductOf } from "@/domain/RecentProduct";
import { invoicePagePayload } from "@/inventory/invoice-list";
import { productsWithStock } from "@/invoices/SaleProducts";
import { EMPTY, formatCount } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { InvoicePage } from "@/queries/InvoicePage";
import { SearchProductStock } from "@/queries/SearchProductStock";
import { AppRoute } from "@/routes";
import { CurrentAppRoute } from "@/shell/RouteProvider";
import { ThemeProvider, ThemeProviderMessage } from "@/shell/ThemeProvider";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import {
  Command as CommandRoot,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandShortcut,
} from "@/ui/Command";
import { Kbd, KbdGroup } from "@/ui/Kbd";
import {
  RecentProductsProvider,
  RecentProductsProviderMessage,
} from "@/workspace/RecentProductsProvider";
import { SaleDraftsProvider, SaleDraftsProviderMessage } from "@/workspace/SaleDraftsProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const CommandMenuModel = Schema.Struct({
  query: Schema.String,
  scope: Scope,
  page: Schema.NullOr(RecentProduct),
  rootQuery: Schema.String,
  highlighted: Schema.NullOr(Schema.String),
});
type CommandMenuModel = typeof CommandMenuModel.Type;

const CommandMenuMessage = UiSchema.TaggedEnum({
  UpdatedCommandQuery: { value: Schema.String, reason: AutocompleteChangeReason },
  HighlightedCommandEntry: { value: Schema.NullOr(Schema.String) },
  ClickedScope: { scope: Scope },
  ClickedBackToResults: {},
  PressedTab: { backwards: Schema.Boolean },
  PressedEnter: {},
  PressedBackspace: {},
  PressedAddToSale: {},
  PressedOpenActions: {},
  ResolvedStartSale: { onNewInvoice: Schema.Boolean },
  RequestedCloseCommandDialog: { reason: Schema.String },
  SettledCommandDialog: { open: Schema.Boolean },
});

const SearchInput = Html.ref("CommandMenuSearchInput", "input");

const INITIAL: CommandMenuModel = {
  query: "",
  scope: "all",
  page: null,
  rootQuery: "",
  highlighted: null,
};

type Found = Option.Option<Parameters<typeof productsWithStock>[0]>;

const groupsOf = (input: {
  readonly model: CommandMenuModel;
  readonly found: Found;
  readonly invoices: Option.Option<ReadonlyArray<Invoice>>;
  readonly recents: ReadonlyArray<RecentProduct>;
  readonly staff: StaffState;
  readonly theme: "dark" | "light";
}): ReadonlyArray<EntryGroup> => {
  const { found, invoices, model, recents, staff, theme } = input;
  if (model.page !== null) {
    return pageGroups(allowed(staff, productPageActions(model.page)), model.query);
  }
  return rootGroups({
    actions: allowed(staff, rootActions(theme)),
    invoices: Option.getOrElse(invoices, (): ReadonlyArray<Invoice> => []),
    products: Option.match(found, { onNone: () => [], onSome: productsWithStock }),
    recents,
    scope: model.scope,
    trimmed: model.query.trim(),
  });
};

const entryIndex = (groups: ReadonlyArray<EntryGroup>) =>
  new Map<string, Entry>(groups.flatMap((group) => group.items.map((entry) => [entry.id, entry])));

const highlightedOf = (
  highlighted: string | null,
  groups: ReadonlyArray<EntryGroup>,
): Entry | undefined => {
  const index = entryIndex(groups);
  return (highlighted === null ? undefined : index.get(highlighted)) ?? groups[0]?.items[0];
};

const ProductName = <M>(
  h: Html.H<M>,
  name: string,
  strength: string | null,
  categoryName: string,
) =>
  h.span
    .class("flex min-w-0 flex-1 items-baseline gap-2")
    .children(
      h.span
        .class("min-w-0 truncate")
        .children(
          name,
          strength !== null && h.span.class("text-muted-foreground").children(` ${strength}`),
        ),
      h.span
        .class("max-w-40 shrink-0 truncate text-xs text-muted-foreground")
        .children(categoryName),
    );

const EntryRow = <M>(h: Html.H<M>, entry: Entry) => {
  switch (entry.kind) {
    case "product": {
      const { product } = entry;
      const stock = productStock(product);
      return h.span
        .class("flex min-w-0 flex-1 items-center gap-4")
        .children(
          ProductName(h, product.name, product.strength, product.category.name),
          h.span
            .class("w-28 shrink-0 text-right text-xs text-muted-foreground tabular-nums")
            .children(stock <= 0 ? "Out of stock" : formatCount(stock, "unit")),
          h.span
            .class("w-20 shrink-0 text-right tabular-nums")
            .children(product.unitPrice === null ? EMPTY : formatPrice(product.unitPrice)),
        );
    }
    case "recent":
      return h.span
        .class("flex min-w-0 flex-1 items-center gap-4")
        .children(
          ProductName(h, entry.recent.name, entry.recent.strength, entry.recent.categoryName),
        );
    case "invoice":
      return h.span
        .class("flex min-w-0 flex-1 items-center gap-4")
        .children(
          h.span
            .class("flex min-w-0 flex-1 items-baseline gap-2")
            .children(
              h.span
                .class("shrink-0 tabular-nums")
                .children(`#${formatInvoiceNumber(entry.invoice.invoiceNumber)}`),
              h.span
                .class("min-w-0 truncate text-muted-foreground")
                .children(entry.invoice.customerName || EMPTY),
            ),
          h.span
            .class("w-28 shrink-0 text-right text-xs text-muted-foreground tabular-nums")
            .children(formatDate(entry.invoice.createdAt)),
          h.span
            .class("w-20 shrink-0 text-right tabular-nums")
            .children(formatPrice(entry.invoice.total)),
        );
    case "action":
      return h.span
        .class("flex min-w-0 flex-1 items-center gap-2.5")
        .children(
          Icon(h, entry.icon).class("size-4 shrink-0 text-muted-foreground"),
          h.span.class("min-w-0 flex-1 truncate").children(entry.label),
          entry.shortcut !== undefined && CommandShortcut(h).children(entry.shortcut),
        );
  }
};

const Hint = <M, const K extends View.Children<M>>(h: Html.H<M>, keys: K, label: string) =>
  h.span
    .class("flex items-center gap-1.5 whitespace-nowrap")
    .children(keys, h.span.children(label));

const enterKey = <M>(h: Html.H<M>) => Kbd(h).children(Icon(h, CornerDownLeftIcon));

const FooterHints = <M>(h: Html.H<M>, entry: Entry | undefined, inPage: boolean) => {
  const navigate = Hint(
    h,
    [
      KbdGroup(h).children(
        Kbd(h).children(Icon(h, ArrowUp01Icon)),
        Kbd(h).children(Icon(h, ArrowDown01Icon)),
      ),
    ],
    "Navigate",
  );
  if (inPage) {
    return h.div.class("flex items-center gap-4").children(navigate, Hint(h, [enterKey(h)], "Run"));
  }
  if (entry === undefined) return h.span;
  if (entry.kind === "product" || entry.kind === "recent") {
    return h.div
      .class("flex items-center gap-4")
      .children(
        Hint(h, [enterKey(h)], "Open"),
        Hint(h, [KbdGroup(h).children(Kbd(h).children("Ctrl"), enterKey(h))], "Add to sale"),
        Hint(h, [KbdGroup(h).children(Kbd(h).children("Ctrl"), Kbd(h).children("."))], "Actions"),
      );
  }
  return h.div
    .class("flex items-center gap-4")
    .children(navigate, Hint(h, [enterKey(h)], entry.kind === "invoice" ? "Open invoice" : "Run"));
};

export const CommandMenu = Html.component({
  name: "CommandMenu",
  props: Schema.Struct({ open: Schema.Boolean }),
  model: CommandMenuModel,
  message: CommandMenuMessage,
  reads: {
    menu: CommandMenuProvider,
    drafts: SaleDraftsProvider,
    recents: RecentProductsProvider,
    status: WorkspaceStatus,
    theme: ThemeProvider,
  },
  queries: {
    found: {
      query: SearchProductStock,
      args: ({ model, props }) =>
        props.open && model.page === null && searchesProducts(model.scope, model.query.trim())
          ? { query: model.query.trim(), limit: PRODUCT_LIMIT }
          : undefined,
      debounce: "80 millis",
    },
    invoices: {
      query: InvoicePage,
      args: ({ model, props }) =>
        props.open && model.page === null && searchesInvoices(model.scope, model.query.trim())
          ? invoicePagePayload({
              filters: {},
              pageIndex: 0,
              pageSize: INVOICE_WINDOW,
              sort: { column: "createdAt", direction: "desc" },
            })
          : undefined,
    },
  },
  restore: false,
}).make({
  init: () => INITIAL,
  update: ($, message) => {
    const staff = Option.getOrElse($.reads.status.staff, () => ({ _tag: "disabled" }) as const);
    const groups = () =>
      groupsOf({
        found: AsyncResult.value($.queries.found),
        invoices: AsyncResult.value($.queries.invoices),
        model: $.model,
        recents: $.reads.recents,
        staff,
        theme: $.reads.theme.resolved,
      });
    const highlightedEntry = () => highlightedOf($.model.highlighted, groups());
    const target = () => $.model.page ?? entryTarget(highlightedEntry());
    const close = () =>
      $.send(CommandMenuProvider, CommandMenuProviderRequests.RequestedCloseCommandMenu());
    const go = (route: AppRoute) => Router.push(AppRoute, route).pipe(Command.asNoop);
    const visit = (product: RecentProduct, route: AppRoute) =>
      $.send(
        RecentProductsProvider,
        RecentProductsProviderMessage.RequestedRememberRecentProduct({ product }),
      )
        .send(CommandMenuProvider, CommandMenuProviderRequests.RequestedCloseCommandMenu())
        .run(go(route));
    const runAction = (action: ActionEntry) => {
      const { target: to } = action;
      switch (to._tag) {
        case "Go":
          return close().run(go(to.route));
        case "StartSale":
          return close().run(
            CurrentAppRoute.make().pipe(
              Command.map((route) =>
                CommandMenuMessage.ResolvedStartSale({ onNewInvoice: route._tag === "NewInvoice" }),
              ),
            ),
          );
        case "ToggleTheme":
          return $.send(
            ThemeProvider,
            ThemeProviderMessage.RequestedThemePreference({
              preference: $.reads.theme.resolved === "dark" ? "light" : "dark",
            }),
          );
        case "OpenProduct":
          return visit(to.target, AppRoute.Product({ params: { productId: to.target.id } }));
        case "AddToSale":
          return visit(to.target, AppRoute.NewInvoice({ search: { add: to.target.id } }));
        case "AddStock":
          return visit(
            to.target,
            AppRoute.Product({ params: { productId: to.target.id }, search: { addStock: true } }),
          );
        case "EditProduct":
          return visit(to.target, AppRoute.EditProduct({ params: { productId: to.target.id } }));
      }
    };
    const runEntry = (entry: Entry) => {
      switch (entry.kind) {
        case "product":
          return visit(
            recentProductOf(entry.product),
            AppRoute.Product({ params: { productId: entry.product.id } }),
          );
        case "recent":
          return visit(entry.recent, AppRoute.Product({ params: { productId: entry.recent.id } }));
        case "invoice":
          return close().run(go(AppRoute.Invoice({ params: { invoiceId: entry.invoice.id } })));
        case "action":
          return runAction(entry);
      }
    };
    const focusSearch = HtmlCommand.focus(SearchInput, () => undefined).pipe(Command.asNoop);
    const openActions = () => {
      const product = target();
      return product === undefined || $.model.page !== null
        ? $.model
        : $.evolve({ page: product, rootQuery: $.model.query, query: "", highlighted: null }).run(
            focusSearch,
          );
    };
    const closePage = () =>
      $.evolve({ page: null, query: $.model.rootQuery, highlighted: null }).run(focusSearch);
    return CommandMenuMessage.match(message, {
      UpdatedCommandQuery: ({ reason, value }) => {
        if (reason === "item-press") {
          const entry = highlightedEntry();
          return entry === undefined ? $.model : runEntry(entry);
        }
        return reason === "input-change" || reason === "input-clear" || reason === "clear-press"
          ? $.evolve({ query: value, highlighted: null })
          : $.model;
      },
      HighlightedCommandEntry: ({ value }) => $.evolve({ highlighted: value }),
      ClickedScope: ({ scope }) => $.evolve({ scope, highlighted: null }).run(focusSearch),
      ClickedBackToResults: () => closePage(),
      PressedTab: ({ backwards }) => {
        if ($.model.page !== null) return $.model;
        const index = SCOPES.findIndex((entry) => entry.value === $.model.scope);
        const next = SCOPES[(index + (backwards ? -1 : 1) + SCOPES.length) % SCOPES.length];
        return next === undefined ? $.model : $.evolve({ scope: next.value, highlighted: null });
      },
      PressedEnter: () => {
        const entry = highlightedEntry();
        return entry === undefined ? $.model : runEntry(entry);
      },
      PressedBackspace: () =>
        $.model.page !== null && $.model.query === "" ? closePage() : $.model,
      PressedAddToSale: () => {
        const product = target();
        return product === undefined
          ? $.model
          : visit(product, AppRoute.NewInvoice({ search: { add: product.id } }));
      },
      PressedOpenActions: () => openActions(),
      ResolvedStartSale: ({ onNewInvoice }) =>
        onNewInvoice
          ? $.send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedOpenSaleDraft())
          : $.run(go(AppRoute.NewInvoice())),
      RequestedCloseCommandDialog: ({ reason }) => {
        if (reason === "escape-key" && $.model.page !== null) return closePage();
        if (reason === "escape-key" && $.model.query !== "") {
          return $.evolve({ query: "", highlighted: null });
        }
        return close();
      },
      SettledCommandDialog: ({ open }) => (open ? $.model : INITIAL),
    });
  },
  subscriptions: ({ props }) => [
    props.open &&
      HtmlSubscription.shortcuts(
        [
          {
            key: "Tab",
            message: CommandMenuMessage.PressedTab({ backwards: false }),
            shift: false,
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Tab",
            message: CommandMenuMessage.PressedTab({ backwards: true }),
            shift: true,
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Enter",
            message: CommandMenuMessage.PressedEnter(),
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Backspace",
            message: CommandMenuMessage.PressedBackspace(),
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Enter",
            message: CommandMenuMessage.PressedAddToSale(),
            mod: true,
            whileModal: true,
            whileTyping: true,
          },
          {
            key: ".",
            message: CommandMenuMessage.PressedOpenActions(),
            mod: true,
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Enter",
            message: CommandMenuMessage.PressedOpenActions(),
            alt: true,
            whileModal: true,
            whileTyping: true,
          },
          {
            key: "Enter",
            message: CommandMenuMessage.PressedOpenActions(),
            shift: true,
            whileModal: true,
            whileTyping: true,
          },
        ],
        { capture: true, preventDefault: true },
      ),
  ],
  view: (h, model) => {
    const groups = h.props.open
      ? groupsOf({
          found: AsyncResult.value(h.queries.found),
          invoices: AsyncResult.value(h.queries.invoices),
          model,
          recents: h.reads.recents,
          staff: Option.getOrElse(h.reads.status.staff, () => ({ _tag: "disabled" }) as const),
          theme: h.reads.theme.resolved,
        })
      : [];
    const index = groups.length === 0 ? new Map<string, Entry>() : entryIndex(groups);
    const trimmed = h.props.open ? model.query.trim() : "";
    const items =
      groups.length === 0
        ? []
        : groups.flatMap((group) =>
            group.items.map((entry) => ({
              group: group.value,
              label: entryLabel(entry),
              value: entry.id,
            })),
          );
    const highlighted = groups.length === 0 ? undefined : highlightedOf(model.highlighted, groups);
    return CommandDialog(h, {
      key: "dialog",
      props: { open: h.props.open },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: ({ reason }) => CommandMenuMessage.RequestedCloseCommandDialog({ reason }),
        Settled: ({ open }) => CommandMenuMessage.SettledCommandDialog({ open }),
      },
      view: (dialog) =>
        h.div.class("contents").children(
          CommandDialogPopup(h, dialog, {
            class: "max-h-128 max-w-2xl",
            children: () => [
              CommandRoot(h, {
                key: "command",
                props: {
                  filter: "none",
                  items,
                  value: model.query,
                },
                onEmit: {
                  RequestedOpen: () => undefined,
                  RequestedClose: () => undefined,
                  Updated: ({ reason, value }) =>
                    CommandMenuMessage.UpdatedCommandQuery({ reason, value }),
                  Highlighted: ({ value }) => CommandMenuMessage.HighlightedCommandEntry({ value }),
                  Settled: () => undefined,
                },
                view: (command) =>
                  h.div.class("contents").children(
                    CommandInput(h, command, {
                      element: dialog.initialFocus(h.input.ref(SearchInput)),
                      placeholder:
                        model.page === null ? PLACEHOLDERS[model.scope] : "Search actions…",
                    }),
                    h.div.class("flex min-h-0 flex-col px-1").children(
                      CommandPanel(h).children(
                        model.page === null
                          ? h.div
                              .attr("aria-label", "Search scope")
                              .attr("role", "group")
                              .class("flex shrink-0 items-center gap-1.5 px-3 pt-3")
                              .children(
                                SCOPES.map((entry) =>
                                  Button(h, {
                                    size: "sm",
                                    variant: entry.value === model.scope ? "secondary" : "ghost",
                                  })
                                    .key(entry.value)
                                    .attr(
                                      "aria-pressed",
                                      entry.value === model.scope ? "true" : "false",
                                    )
                                    .attr("tabindex", "-1")
                                    .on(
                                      "click",
                                      CommandMenuMessage.ClickedScope({ scope: entry.value }),
                                    )
                                    .children(entry.label),
                                ),
                              )
                          : h.div
                              .class("flex h-9 shrink-0 items-center gap-2 px-4 pt-1 text-sm")
                              .children(
                                Button(h, { size: "icon-xs", variant: "ghost" })
                                  .attr("aria-label", "Back to results")
                                  .attr("tabindex", "-1")
                                  .on("click", CommandMenuMessage.ClickedBackToResults())
                                  .children(Icon(h, ArrowLeft01Icon)),
                                Badge(h, { variant: "outline" }).children(
                                  h.span
                                    .class("max-w-80 truncate")
                                    .children(productLabel(model.page)),
                                ),
                                h.span
                                  .class("truncate text-xs text-muted-foreground")
                                  .children(model.page.categoryName),
                              ),
                        CommandEmpty(h, command).children(
                          emptyMessage(model.scope, trimmed, model.page !== null),
                        ),
                        CommandList(h, command).children(
                          command.groups.map((group) =>
                            CommandGroup(h, command, { group: group.key ?? "" }).children(
                              CommandGroupLabel(h, command, { group: group.key ?? "" }).children(
                                group.key,
                              ),
                              group.items.map((item) => {
                                const entry = index.get(item.value);
                                return (
                                  entry !== undefined &&
                                  CommandItem(h, command, { value: item.value })
                                    .key(item.value)
                                    .children(EntryRow(h, entry))
                                );
                              }),
                            ),
                          ),
                        ),
                      ),
                    ),
                    CommandFooter(h).children(
                      h.div
                        .class("-my-1.5 flex w-full items-center justify-between gap-2")
                        .children(
                          FooterHints(h, highlighted, model.page !== null),
                          h.div
                            .class("flex items-center gap-4")
                            .children(
                              model.page === null && Hint(h, [Kbd(h).children("Tab")], "Scope"),
                              Hint(
                                h,
                                [Kbd(h).children("Esc")],
                                model.page === null ? "Close" : "Back",
                              ),
                            ),
                        ),
                    ),
                  ),
              }),
            ],
          }),
        ),
    });
  },
});
