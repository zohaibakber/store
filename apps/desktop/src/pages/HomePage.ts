import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Placeholder } from "@/components/Placeholder";
import { ProductSummary } from "@/queries/ProductSummary";
import { AppRoute } from "@/routes";

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: Schema.Struct({ route: AppRoute.subset(["Home"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { summary: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Placeholder(h, h.props.route).children(
      AsyncResult.match(h.queries.summary, {
        onInitial: () => h.p("Counting products"),
        onFailure: () => h.p("The product count could not be read."),
        onSuccess: ({ value }) =>
          h.p.attr("data-product-count", String(value.count)).children(`${value.count} products`),
      }),
    ),
});

export const HomePage = HomePageNoDeps.pipe(Component.provide(ProductSummary.layer));
