import { Component, Mount, UiSchema } from "@effect/ui";
import { AutocompleteChangeReason } from "@effect/ui-kit";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { type Product, productStock } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Icon } from "@/components/Icon";
import { parseSaleQuery } from "@/components/invoices/sale-query";
import { RecentProduct } from "@/domain/RecentProduct";
import { productsWithStock } from "@/invoices/SaleProducts";
import { formatNumber } from "@/lib/format";
import { SALE_SEARCH_LIMIT } from "@/lib/sale-drafts";
import { SearchProductStock } from "@/queries/SearchProductStock";
import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
  AutocompleteStatus,
} from "@/ui/Autocomplete";
import { Badge } from "@/ui/Badge";
import { Kbd } from "@/ui/Kbd";
import { RecentProductsProvider } from "@/workspace/RecentProductsProvider";
import { SaleDraftsProvider, SaleDraftsProviderMessage } from "@/workspace/SaleDraftsProvider";

const ProductPickerMessage = UiSchema.TaggedEnum({
  RequestedOpenProductSuggestions: {},
  RequestedCloseProductSuggestions: {},
  UpdatedProductQuery: { value: Schema.String, reason: AutocompleteChangeReason },
  HighlightedProductSuggestion: { value: Schema.NullOr(Schema.String) },
  PressedSlashKey: {},
});

export const ProductPickerEvents = UiSchema.TaggedEnum({
  Picked: { recent: RecentProduct, quantity: Schema.Number },
});

const FocusSearch = Mount.makeStream(
  "FocusSearch",
  { args: { request: Schema.Natural } },
  (node: HTMLElement, _args, changes) =>
    Stream.mapEffect(changes, () =>
      Effect.sync(() => {
        const input = node.querySelector("input");
        input?.focus();
        input?.select();
      }),
    ),
);

interface Suggestion {
  readonly recent: RecentProduct;
  readonly product: Product | null;
}

export const recentOf = (product: Product): RecentProduct => ({
  id: product.id,
  name: product.name,
  strength: product.strength,
  categoryName: product.category.name,
});

const suggestionsOf = (
  term: string,
  found: Option.Option<Parameters<typeof productsWithStock>[0]>,
  recents: ReadonlyArray<RecentProduct>,
): ReadonlyArray<Suggestion> =>
  term === ""
    ? recents.map((recent) => ({ recent, product: null }))
    : Option.match(found, {
        onNone: () => [],
        onSome: (stock) =>
          productsWithStock(stock).map((product) => ({ recent: recentOf(product), product })),
      });

const ProductName = <M>(h: Html.H<M>, recent: RecentProduct) =>
  h.span
    .class("flex min-w-0 flex-1 items-baseline gap-1.5")
    .children(
      h.span.class("min-w-0 truncate").children(recent.name),
      recent.strength !== null &&
        h.span.class("shrink-0 text-muted-foreground").children(recent.strength),
      h.span
        .class("min-w-0 flex-1 basis-0 truncate text-xs text-muted-foreground")
        .children(recent.categoryName),
    );

const ProductOption = <M>(h: Html.H<M>, suggestion: Suggestion) => {
  const { product, recent } = suggestion;
  if (product === null) return ProductName(h, recent);
  const stock = productStock(product);
  return [
    ProductName(h, recent),
    h.span
      .class("ms-3 text-muted-foreground tabular-nums")
      .children(formatPrice(product.unitPrice)),
    h.span
      .class("ms-3 flex w-24 justify-end")
      .children(
        Badge(h, { variant: stock === 0 ? "outline" : "secondary" }).children(
          stock === 0 ? "Out of stock" : `${formatNumber(stock)} in stock`,
        ),
      ),
  ];
};

export const ProductPickerNoDeps = Html.component({
  name: "ProductPicker",
  model: Schema.Struct({
    query: Schema.String,
    open: Schema.Boolean,
    highlighted: Schema.NullOr(Schema.String),
  }),
  message: ProductPickerMessage,
  events: ProductPickerEvents,
  queries: {
    found: {
      query: SearchProductStock,
      args: ({ model }) => {
        const { term } = parseSaleQuery(model.query);
        return term === "" ? undefined : { query: term, limit: SALE_SEARCH_LIMIT };
      },
      debounce: "80 millis",
    },
  },
  reads: { recents: RecentProductsProvider, drafts: SaleDraftsProvider },
  restore: false,
}).make({
  init: () => ({ query: "", open: false, highlighted: null }),
  update: ($, message) =>
    ProductPickerMessage.match(message, {
      RequestedOpenProductSuggestions: () => $.evolve({ open: true }),
      RequestedCloseProductSuggestions: () => $.evolve({ open: false }),
      HighlightedProductSuggestion: ({ value }) => $.evolve({ highlighted: value }),
      PressedSlashKey: () =>
        $.send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedFocusSaleSearch()),
      UpdatedProductQuery: ({ reason, value }) => {
        if (reason !== "item-press") return $.evolve({ query: value });
        const { quantity, term } = parseSaleQuery($.model.query);
        if (AsyncResult.isWaiting($.queries.found)) return $.model;
        const named = suggestionsOf(
          term,
          AsyncResult.value($.queries.found),
          $.reads.recents,
        ).filter(({ recent }) => recent.name === value);
        const picked =
          named.length === 1
            ? named[0]
            : named.find(({ recent }) => recent.id === $.model.highlighted);
        return picked === undefined
          ? $.model
          : $.evolve({ query: "", open: false }).emit(
              ProductPickerEvents.Picked({ recent: picked.recent, quantity }),
            );
      },
    }),
  subscriptions: () => [
    HtmlSubscription.shortcuts([{ key: "/", message: ProductPickerMessage.PressedSlashKey() }]),
  ],
  view: (h, model) => {
    const { term } = parseSaleQuery(model.query);
    const suggestions = suggestionsOf(term, AsyncResult.value(h.queries.found), h.reads.recents);
    const byId = new Map<string, Suggestion>(
      suggestions.map((suggestion) => [suggestion.recent.id, suggestion]),
    );
    return h.div
      .class("group/picker flex flex-col gap-1.5")
      .onMount(
        FocusSearch({ request: h.reads.drafts.searchFocus }).pipe(Mount.map(() => Component.noop)),
      )
      .children(
        Autocomplete(h, {
          key: "search",
          props: {
            open: model.open && (suggestions.length > 0 || term !== ""),
            value: model.query,
            filter: "none",
            autoHighlight: "always",
            items: suggestions.map(({ recent }) => ({ value: recent.id, label: recent.name })),
          },
          onEmit: {
            RequestedOpen: () => ProductPickerMessage.RequestedOpenProductSuggestions(),
            RequestedClose: () => ProductPickerMessage.RequestedCloseProductSuggestions(),
            Updated: ({ reason, value }) =>
              ProductPickerMessage.UpdatedProductQuery({ reason, value }),
            Highlighted: ({ value }) =>
              ProductPickerMessage.HighlightedProductSuggestion({ value }),
            Settled: () => undefined,
          },
          view: (autocomplete) =>
            h.div(
              AutocompleteInput(h, autocomplete, {
                placeholder: "Search products to add…",
                showClear: true,
                startAddon: Icon(h, Search01Icon),
              }),
              AutocompletePopup(h, autocomplete, {
                children: [
                  term === "" && AutocompleteStatus(h, autocomplete).children("Recent products"),
                  AutocompleteEmpty(h, autocomplete).children("No matching products."),
                  AutocompleteList(h, autocomplete).children(
                    autocomplete.items.map(({ value }) => {
                      const suggestion = byId.get(value);
                      return (
                        suggestion !== undefined &&
                        AutocompleteItem(h, autocomplete, { value }).children(
                          ProductOption(h, suggestion),
                        )
                      );
                    }),
                  ),
                ],
              }),
            ),
        }),
        h.p
          .class(
            "invisible flex items-center gap-1 text-xs text-muted-foreground group-focus-within/picker:visible",
          )
          .children("Type ", Kbd(h).children("3*"), " before a name to add 3 at once."),
      );
  },
});

export const ProductPicker = ProductPickerNoDeps.pipe(
  Component.provide(Layer.mergeAll(SearchProductStock.layer)),
);
