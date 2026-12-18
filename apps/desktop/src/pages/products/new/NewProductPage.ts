import { ProductId } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DetailLoadError } from "@/components/DetailLoadError";
import { PageLoading } from "@/components/Loading";
import { titleOf } from "@/domain/RouteMeta";
import { PRODUCT_FORM_FACETS, suggestionsFrom } from "@/inventory/product-list";
import { ProductForm } from "@/products/ProductForm";
import { Categories } from "@/queries/Categories";
import { ProductSummary } from "@/queries/ProductSummary";
import { AppRoute } from "@/routes";

const NewProductPageMessage = UiSchema.TaggedEnum({
  SavedProduct: { id: ProductId },
  CancelledProductForm: {},
});

export const NewProductPageNoDeps = Html.component({
  name: "NewProductPage",
  props: Schema.Struct({ route: AppRoute.subset(["NewProduct"]) }),
  model: Schema.Null,
  message: NewProductPageMessage,
  queries: {
    categories: { query: Categories, args: () => ({}) },
    facets: {
      query: ProductSummary,
      args: () => ({ filters: {}, distinct: PRODUCT_FORM_FACETS }),
    },
  },
}).make({
  init: () => null,
  update: ($, message) =>
    NewProductPageMessage.match(message, {
      SavedProduct: ({ id }) =>
        $.run(
          Router.push(AppRoute, AppRoute.Product({ params: { productId: id } })).pipe(
            Command.asNoop,
          ),
        ),
      CancelledProductForm: () =>
        $.run(Router.push(AppRoute, AppRoute.Products()).pipe(Command.asNoop)),
    }),
  head: () => [Head.title(titleOf(AppRoute.NewProduct()))],
  view: (h) => {
    if (AsyncResult.isFailure(h.queries.categories)) {
      return DetailLoadError(h, { error: h.queries.categories.cause, subject: "categories" });
    }
    if (!AsyncResult.isSuccess(h.queries.categories)) return PageLoading(h);
    const suggestions = AsyncResult.isSuccess(h.queries.facets)
      ? suggestionsFrom(h.queries.facets.value)
      : { names: [], aisles: [], compositions: [] };
    return ProductForm(h, {
      key: "form",
      props: {
        product: null,
        categories: h.queries.categories.value,
        suggestions,
      },
      onEmit: {
        Saved: ({ id }) => NewProductPageMessage.SavedProduct({ id }),
        Cancelled: () => NewProductPageMessage.CancelledProductForm(),
      },
    });
  },
});

export const NewProductPage = NewProductPageNoDeps.pipe(
  Component.provide([Categories.layer, ProductSummary.layer]),
);
