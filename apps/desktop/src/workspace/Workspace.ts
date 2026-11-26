import { Command, Component, Query, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { OrganizationId, StaffState, UserId } from "@store/contracts";
import {
  FULL_INVALIDATION_KEY,
  INSIGHTS_KEY,
  ReplicaKey,
  ReplicaUnavailableReason,
  SyncHealth,
} from "@store/contracts/replica";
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
import { rowEntries } from "@/queries/RowEntries";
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
    invalidates: ({ keys }) => [...keys.map(Query.Tag), ...rowEntries(keys)],
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

export class RetryRecovery extends Command.Service<RetryRecovery>()("inventory/RetryRecovery", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ retryRecovery }) =>
        () =>
          retryRecovery,
    ),
  );
}

export class WakeSync extends Command.Service<WakeSync>()("inventory/WakeSync", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ wake }) =>
        () =>
          wake,
    ),
  );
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

const WorkspaceStatusMessage = UiSchema.TaggedEnum({
  ChangedSync: { sync: SyncHealth },
  ChangedUnavailable: { unavailable: Schema.Option(ReplicaUnavailableReason) },
  ChangedStaff: { staff: StaffState },
});

export const WorkspaceStatus = Html.component({
  name: "WorkspaceStatus",
  model: Schema.Struct({
    sync: SyncHealth,
    unavailable: Schema.Option(ReplicaUnavailableReason),
    staff: Schema.Option(StaffState),
  }),
  message: WorkspaceStatusMessage,
  shares: ({ model: { sync, unavailable, staff } }) => ({ sync, unavailable, staff }),
}).make({
  init: () => ({ sync: { _tag: "running" }, unavailable: Option.none(), staff: Option.none() }),
  update: ($, message) =>
    WorkspaceStatusMessage.match(message, {
      ChangedSync: ({ sync }) => $.evolve({ sync }),
      ChangedUnavailable: ({ unavailable }) => $.evolve({ unavailable }),
      ChangedStaff: ({ staff }) => $.evolve({ staff: Option.some(staff) }),
    }),
  subscriptions: () => [
    Subscription.make(
      "sync",
      fromWorkspace((workspace) => workspace.health).pipe(
        Stream.map((sync) => WorkspaceStatusMessage.ChangedSync({ sync })),
      ),
    ),
    Subscription.make(
      "unavailable",
      fromWorkspace((workspace) => workspace.unavailable).pipe(
        Stream.map((unavailable) => WorkspaceStatusMessage.ChangedUnavailable({ unavailable })),
      ),
    ),
    Subscription.make(
      "staff",
      fromWorkspace((workspace) => workspace.staffState).pipe(
        Stream.map((staff) => WorkspaceStatusMessage.ChangedStaff({ staff })),
      ),
    ),
  ],
});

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
    return WorkspaceStatus(h, {
      key: "status",
      view: () =>
        h.div.attr("data-app-shell", "").children(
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
        ),
    });
  },
});

export const Workspace = Component.provide(
  WorkspaceNoDeps,
  {
    key: (props, model) => ({ scope: props.scope, attempt: model.attempt }),
    layer: ({ scope }) =>
      Layer.mergeAll(InvalidateTouched.layer, RetryRecovery.layer, WakeSync.layer).pipe(
        Layer.provideMerge(InventoryWorkspace.layer(scope)),
      ),
  },
  {
    onFailure: (failure) =>
      WorkspaceMessage.FailedOpenWorkspace({ message: openFailureCopy(failure) }),
  },
);
