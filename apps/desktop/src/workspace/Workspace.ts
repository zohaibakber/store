import { Command, Component, Query, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { OrganizationId, UserId } from "@store/contracts";
import { FULL_INVALIDATION_KEY, INSIGHTS_KEY, ReplicaKey } from "@store/contracts/replica";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Loading } from "@/components/Loading";
import { CATALOG_STORAGE_UNAVAILABLE, type CatalogOpenFailure } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { HomePage } from "@/pages/HomePage";
import {
  CategoriesPage,
  SuppliersPage,
  RestockPage,
  ProductsPage,
  NewProductPage,
  ProductPage,
  EditProductPage,
  InvoicesPage,
  NewInvoicePage,
  InvoicePage,
  PurchasesPage,
  PurchasePage,
  SettingsPage,
  SettingsSectionPage,
  SignInPage,
  NotFoundPage,
  KitGalleryPage,
} from "@/pages/lazy";
import { AppRoute } from "@/routes";

export const WorkspaceScope = Schema.Struct({ organizationId: OrganizationId, userId: UserId });

export const WorkspaceMessage = UiSchema.TaggedEnum({
  LandedCommit: { touchedKeys: Schema.Array(ReplicaKey) },
  ChangedInsights: {},
  MovedGeneration: {},
  FailedOpenWorkspace: { message: Schema.String },
  ClickedRetryOpenWorkspace: {},
});

export class InvalidateTouched extends Command.Service<InvalidateTouched>()(
  "inventory/InvalidateTouched",
  {
    args: { keys: Schema.Array(ReplicaKey) },
    success: Schema.Void,
    invalidates: ({ keys }) => keys.map(Query.Tag),
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const invalidate = (keys: ReadonlyArray<ReplicaKey>) =>
  InvalidateTouched.make({ keys }).pipe(Command.asNoop);

const openFailureCopy = (failure: AsyncResult.Failure<never, CatalogOpenFailure>) =>
  Option.match(Cause.findErrorOption(failure.cause), {
    onNone: () => CATALOG_STORAGE_UNAVAILABLE,
    onSome: (error) => error.message,
  });

const fromWorkspace = <A>(pick: (workspace: InventoryWorkspace["Service"]) => Stream.Stream<A>) =>
  Stream.unwrap(Effect.map(InventoryWorkspace, pick));

export const WorkspaceNoDeps = Html.component({
  name: "Workspace",
  props: Schema.Struct({ scope: WorkspaceScope, route: AppRoute }),
  model: Schema.Struct({
    attempt: Schema.Number,
    opened: Schema.Boolean,
    failure: Schema.NullOr(Schema.String),
  }),
  message: WorkspaceMessage,
}).make({
  init: () => ({ attempt: 0, opened: false, failure: null }),
  update: ($, message) =>
    WorkspaceMessage.match(message, {
      LandedCommit: ({ touchedKeys }) => $.run(invalidate(touchedKeys)),
      ChangedInsights: () => $.run(invalidate([INSIGHTS_KEY])),
      MovedGeneration: () =>
        $.model.opened ? $.run(invalidate([FULL_INVALIDATION_KEY])) : $.evolve({ opened: true }),
      FailedOpenWorkspace: ({ message }) => $.evolve({ failure: message }),
      ClickedRetryOpenWorkspace: () =>
        $.evolve({ failure: null, attempt: (attempt) => attempt + 1 }),
    }),
  subscriptions: () => [
    Subscription.make(
      "commits",
      fromWorkspace((workspace) => workspace.commits).pipe(
        Stream.map((touchedKeys) => WorkspaceMessage.LandedCommit({ touchedKeys })),
      ),
    ),
    Subscription.make(
      "insights",
      fromWorkspace((workspace) => workspace.insightChanges).pipe(
        Stream.map(() => WorkspaceMessage.ChangedInsights()),
      ),
    ),
    Subscription.make(
      "generation",
      fromWorkspace((workspace) => workspace.generation).pipe(
        Stream.filter(Option.isSome),
        Stream.map(() => WorkspaceMessage.MovedGeneration()),
      ),
    ),
  ],
  view: (h, model) => {
    if (model.failure !== null) {
      return h.main
        .class("p-4 text-sm")
        .children(
          h.p(model.failure),
          h.button.on("click", WorkspaceMessage.ClickedRetryOpenWorkspace()).children("Try again"),
        );
    }
    if (!model.opened) return Loading(h);
    const page =
      <R extends AppRoute, V>(
        Page: (
          parent: typeof h,
          options: { readonly key: string; readonly props: { readonly route: R } },
        ) => V,
      ) =>
      (route: R): V =>
        Page(h, { key: AppRoute.printPath(route), props: { route } });
    return h.div.attr("data-app-shell", "").children(
      AppRoute.match(h.props.route, {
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
      }),
    );
  },
});

export const Workspace = Component.provide(
  WorkspaceNoDeps,
  {
    key: (props, model) => ({ scope: props.scope, attempt: model.attempt }),
    layer: ({ scope }) => Layer.merge(InventoryWorkspace.layer(scope), InvalidateTouched.layer),
  },
  {
    onFailure: (failure) =>
      WorkspaceMessage.FailedOpenWorkspace({ message: openFailureCopy(failure) }),
  },
);
