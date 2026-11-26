import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Placeholder } from "@/components/Placeholder";
import { ProductCount } from "@/queries/ProductCount";
import { AppRoute } from "@/routes";

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: Schema.Struct({ route: AppRoute.subset(["Home"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { productCount: { query: ProductCount, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Placeholder(h, h.props.route).children(
      AsyncResult.match(h.queries.productCount, {
        onInitial: () => h.p("Counting products"),
        onFailure: () => h.p("The product count could not be read."),
        onSuccess: ({ value }) =>
          h.p.attr("data-product-count", String(value)).children(`${value} products`),
      }),
    ),
});

export const HomePage = HomePageNoDeps.pipe(Component.provide(ProductCount.layer));
