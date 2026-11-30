import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ProductId } from "@store/contracts";
import { PRODUCT_FACET_COLUMNS } from "@store/contracts/replica";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { DetailLoadError } from "@/components/DetailLoadError";
import { DetailNotFound } from "@/components/DetailNotFound";
import { PageLoading } from "@/components/Loading";
import { titleOf } from "@/domain/RouteMeta";
import { ProductForm } from "@/products/ProductForm";
import { suggestionsFrom } from "@/products/ProductFormLoader";
import { Categories } from "@/queries/Categories";
import { ProductDetail } from "@/queries/ProductDetail";
import { ProductSummary } from "@/queries/ProductSummary";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";

const EditProductPageMessage = UiSchema.TaggedEnum({
  SavedProduct: { id: ProductId },
  CancelledProductForm: {},
});

export const EditProductPageNoDeps = Html.component({
  name: "EditProductPage",
  props: Schema.Struct({ route: AppRoute.subset(["EditProduct"]) }),
  model: Schema.Null,
  message: EditProductPageMessage,
  queries: {
    product: { query: ProductDetail, args: ({ props }) => ({ id: props.route.params.productId }) },
    categories: { query: Categories, args: () => ({}) },
    facets: {
      query: ProductSummary,
      args: () => ({ filters: {}, distinct: PRODUCT_FACET_COLUMNS }),
    },
  },
}).make({
  init: () => null,
  update: ($, message) => {
    const open = (productId: ProductId) =>
      $.run(
        Router.push(AppRoute, AppRoute.Product({ params: { productId } })).pipe(Command.asNoop),
      );
    return EditProductPageMessage.match(message, {
      SavedProduct: ({ id }) => open(id),
      CancelledProductForm: () => open($.props.route.params.productId),
    });
  },
  head: () => [
    Head.title(titleOf(AppRoute.EditProduct({ params: { productId: ProductId.make("") } }))),
  ],
  view: (h) => {
    const { product, categories, facets } = h.queries;
    if (AsyncResult.isFailure(product)) {
      return DetailLoadError(h, { error: product.cause, subject: "product" });
    }
    if (
      !AsyncResult.isSuccess(product) ||
      !AsyncResult.isSuccess(categories) ||
      !AsyncResult.isSuccess(facets)
    ) {
      return PageLoading(h);
    }
    if (product.value === null) {
      return DetailNotFound(h, {
        title: "Product not found",
        children: [
          Button(h, {
            element: h.a.attr("href", AppRoute.print(AppRoute.Products())),
            size: "sm",
            variant: "outline",
          }).children("Back to products"),
        ],
      });
    }
    return ProductForm(h, {
      key: product.value.id,
      props: {
        product: product.value,
        categories: categories.value,
        suggestions: suggestionsFrom(facets.value),
      },
      onEmit: {
        Saved: ({ id }) => EditProductPageMessage.SavedProduct({ id }),
        Cancelled: () => EditProductPageMessage.CancelledProductForm(),
      },
    });
  },
});

export const EditProductPage = EditProductPageNoDeps.pipe(
  Component.provide([ProductDetail.layer, Categories.layer, ProductSummary.layer]),
);
