import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PageLoading } from "@/components/Loading";
import {
  CategoriesPage,
  EditProductPage,
  HomePage,
  InvoicePage,
  InvoicesPage,
  KitGalleryPage,
  NewInvoicePage,
  NewProductPage,
  NotFoundPage,
  ProductPage,
  ProductsPage,
  PurchasePage,
  PurchasesPage,
  RestockPage,
  SettingsPage,
  SettingsSectionPage,
  SignInPage,
  SuppliersPage,
} from "@/pages/lazy";
import { AppRoute } from "@/routes";
import { RouteError } from "@/shell/RouteError";
import { CurrentAppRoute, RouteProvider } from "@/shell/RouteProvider";
import { StaffRouteGuard } from "@/shell/StaffRouteGuard";

const WorkspaceOutletMessage = UiSchema.TaggedEnum({
  InitializedRoute: { route: AppRoute },
  RequestedRoute: { route: AppRoute },
  SettledRoute: { route: AppRoute },
  ClickedRetryPage: {},
});

const samePath = (left: AppRoute, right: AppRoute) =>
  AppRoute.printPath(left) === AppRoute.printPath(right);

export const WorkspaceOutlet = Html.component({
  name: "WorkspaceOutlet",
  props: Schema.Struct({ ready: Schema.Array(Schema.String) }),
  model: Schema.Struct({
    shown: Schema.NullOr(AppRoute),
    pending: Schema.NullOr(AppRoute),
    pageAttempt: Schema.Number,
  }),
  message: WorkspaceOutletMessage,
  reads: {
    route: {
      provider: RouteProvider,
      onChange: (route) => WorkspaceOutletMessage.RequestedRoute({ route }),
    },
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ shown: null, pending: null, pageAttempt: 0 }).run(
      CurrentAppRoute.make().pipe(
        Command.map((route) => WorkspaceOutletMessage.InitializedRoute({ route })),
      ),
    ),
  update: {
    InitializedRoute: ($, { route }) =>
      $.model.shown === null ? $.evolve({ shown: route }) : $.model,
    RequestedRoute: ($, { route }) => {
      const current = $.model.shown;
      if (
        current === null ||
        samePath(current, route) ||
        $.props.ready.includes(AppRoute.print(route))
      ) {
        return $.evolve({ shown: route, pending: null });
      }
      return $.evolve({ pending: route }).run(
        Router.awaitPrefetch(AppRoute, route, { timeout: "120 millis" }).pipe(
          Command.as(WorkspaceOutletMessage.SettledRoute({ route })),
        ),
      );
    },
    SettledRoute: ($, { route }) =>
      $.model.pending === null || AppRoute.print($.model.pending) !== AppRoute.print(route)
        ? $.model
        : $.evolve({ shown: route, pending: null }),
    ClickedRetryPage: ($) => $.evolve({ pageAttempt: (attempt) => attempt + 1 }),
  },
  subscriptions: ({ model }) => [model.pending !== null && Router.unsettled],
  view: (h, model) => {
    const route = model.shown ?? h.reads.route;
    const fallback = (result: AsyncResult.AsyncResult<unknown, unknown>) =>
      result._tag === "Failure"
        ? RouteError(h, {
            error: Cause.squash(result.cause),
            onRetry: WorkspaceOutletMessage.ClickedRetryPage(),
          })
        : PageLoading(h);
    const page =
      <R extends AppRoute, V>(
        Page: (
          parent: typeof h,
          options: {
            readonly key: string;
            readonly props: { readonly route: R };
            readonly fallback: typeof fallback;
          },
        ) => V,
      ) =>
      (matched: R): V =>
        Page(h, {
          fallback,
          key: `${AppRoute.printPath(matched)}:${model.pageAttempt}`,
          props: { route: matched },
        });
    const content = AppRoute.match(route, {
      Home: page(HomePage),
      SignIn: page(SignInPage),
      Categories: page(CategoriesPage),
      Suppliers: page(SuppliersPage),
      Restock: page(RestockPage),
      Products: page(ProductsPage),
      NewProduct: page(NewProductPage),
      Product: page(ProductPage),
      EditProduct: page(EditProductPage),
      Invoices: page(InvoicesPage),
      NewInvoice: page(NewInvoicePage),
      Invoice: page(InvoicePage),
      Purchases: page(PurchasesPage),
      Purchase: page(PurchasePage),
      Settings: page(SettingsPage),
      SettingsSection: page(SettingsSectionPage),
      KitGallery: page(KitGalleryPage),
      NotFound: page(NotFoundPage),
    });
    // A new path needs a fresh scroll origin before VirtualList measures.
    // Search changes keep the current page and its scroll container.
    return h.div
      .key(AppRoute.printPath(route))
      .attr("data-scroll-restoration-id", "app-content")
      .class("min-h-0 flex-1 scrollbar-none overflow-y-auto")
      .children(
        StaffRouteGuard(h, {
          key: "staff-guard",
          props: { route },
          slots: { content },
        }),
      );
  },
});
