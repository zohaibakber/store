import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { SALES_RANGE_DAYS, type SalesRange } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import { SegmentedRadio } from "@/components/SegmentedRadio";
import { insightsContextOf } from "@/domain/InsightsContext";
import { titleOf } from "@/domain/RouteMeta";
import { HomeInsights } from "@/insights/HomeInsights";
import { PlanningButton, PlanningSheet } from "@/insights/PlanningSheet";
import { Welcome } from "@/insights/Welcome";
import { ProductSummary } from "@/queries/ProductSummary";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";

const DEFAULT_RANGE: SalesRange = 30;

const RANGE_OPTIONS = SALES_RANGE_DAYS.map((days) => ({
  value: String(days),
  label: [`${days}D`],
}));

const rangeOf = (value: string): SalesRange | undefined =>
  SALES_RANGE_DAYS.find((days) => String(days) === value);

const HomePageMessage = UiSchema.TaggedEnum({
  PickedRange: { value: Schema.String },
  RequestedOpenPlanning: {},
  RequestedClosePlanning: {},
});

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: Schema.Struct({ route: AppRoute.subset(["Home"]) }),
  model: Schema.Struct({ planning: Schema.Boolean }),
  message: HomePageMessage,
  reads: { policy: StockPolicyProvider, session: SessionProvider },
  queries: { products: { query: ProductSummary, args: () => ({ filters: {}, distinct: [] }) } },
}).make({
  init: () => ({ planning: false }),
  update: ($, message) =>
    HomePageMessage.match(message, {
      PickedRange: ({ value }) => {
        const range = rangeOf(value);
        return range === undefined
          ? $.model
          : $.run(
              Router.patchSearch(AppRoute, $.props.route, {
                range: range === DEFAULT_RANGE ? undefined : range,
              }).pipe(Command.asNoop),
            );
      },
      RequestedOpenPlanning: () => $.evolve({ planning: true }),
      RequestedClosePlanning: () => $.evolve({ planning: false }),
    }),
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h, model) => {
    const range = h.props.route.search.range ?? DEFAULT_RANGE;
    const { policy, session } = h.reads;
    const { products } = h.queries;

    if (AsyncResult.isSuccess(products) && products.value.count === 0) {
      return PageLayout(h).children(
        Welcome(h, {
          workspace: session.workspace,
          signedIn: session.snapshot.status === "authenticated",
        }),
      );
    }

    return PageLayout(h).children(
      PageToolbar(h).children(
        PageHeading(h).class("me-auto").children("Dashboard"),
        SegmentedRadio(h, {
          key: "range",
          label: "Reporting period",
          options: RANGE_OPTIONS,
          value: String(range),
          onPick: (value) => HomePageMessage.PickedRange({ value }),
        }),
        PlanningButton(h, HomePageMessage.RequestedOpenPlanning()),
      ),
      HomeInsights(h, { key: "insights", props: { context: insightsContextOf(policy), range } }),
      model.planning &&
        PlanningSheet(h, {
          key: "planning",
          props: { policy },
          onEmit: { RequestedClose: () => HomePageMessage.RequestedClosePlanning() },
        }),
    );
  },
});

export const HomePage = HomePageNoDeps.pipe(Component.provide(ProductSummary.layer));
