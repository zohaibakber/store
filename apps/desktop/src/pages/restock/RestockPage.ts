import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { PageLayout } from "@/components/PageLayout";
import { insightsContextOf } from "@/domain/InsightsContext";
import { RestockBody } from "@/insights/RestockBody";
import { AppRoute } from "@/routes";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";

export const RestockPage = Html.component({
  name: "RestockPage",
  props: Schema.Struct({ route: AppRoute.subset(["Restock"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { policy: StockPolicyProvider },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    PageLayout(h).children(
      RestockBody(h, {
        key: "restock",
        props: { route: h.props.route, context: insightsContextOf(h.reads.policy) },
      }),
    ),
});
