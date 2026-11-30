import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ProductId } from "@store/contracts";
import { PRODUCT_FACET_COLUMNS } from "@store/contracts/replica";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { PageLoading } from "@/components/Loading";
import { titleOf } from "@/domain/RouteMeta";
import { ProductForm } from "@/products/ProductForm";
import { suggestionsFrom } from "@/products/ProductFormLoader";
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
      args: () => ({ filters: {}, distinct: PRODUCT_FACET_COLUMNS }),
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
  view: (h) =>
    AsyncResult.isSuccess(h.queries.categories) && AsyncResult.isSuccess(h.queries.facets)
      ? ProductForm(h, {
          key: "form",
          props: {
            product: null,
            categories: h.queries.categories.value,
            suggestions: suggestionsFrom(h.queries.facets.value),
          },
          onEmit: {
            Saved: ({ id }) => NewProductPageMessage.SavedProduct({ id }),
            Cancelled: () => NewProductPageMessage.CancelledProductForm(),
          },
        })
      : PageLoading(h),
});

export const NewProductPage = NewProductPageNoDeps.pipe(
  Component.provide([Categories.layer, ProductSummary.layer]),
);
