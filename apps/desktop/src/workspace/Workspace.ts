import { OrganizationId, UserId } from "@store/contracts";
import {
  FULL_INVALIDATION_KEY,
  INSIGHTS_KEY,
  ReplicaKey,
  type SyncHealth,
} from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Component, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loading } from "@/components/Loading";
import { SyncActivityTag } from "@/domain/ReplicaTags";
import { workspaceKeyOf } from "@/domain/WorkspaceKey";
import { ExportBuyList } from "@/insights/RestockBody";
import { CATALOG_STORAGE_UNAVAILABLE, type CatalogOpenFailure } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { CreateCategory, UpdateCategory, DeleteCategory } from "@/pages/categories/CategoriesPage";
import { DeleteProduct } from "@/pages/products/ProductPage";
import { FinishOrder } from "@/pages/purchases/PurchasePage";
import { DeleteSupplier } from "@/pages/suppliers/SuppliersPage";
import { Categories } from "@/queries/Categories";
import { CategoryProductCounts } from "@/queries/CategoryProductCounts";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { InvoiceCount } from "@/queries/InvoiceCount";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { InvoiceHistory } from "@/queries/InvoiceHistory";
import { InvoicePage as InvoicePageQuery } from "@/queries/InvoicePage";
import { InvoiceStaff } from "@/queries/InvoiceStaff";
import { IssuedInvoices } from "@/queries/IssuedInvoices";
import { LearnedSupplierIds } from "@/queries/LearnedSupplierIds";
import { OpenOrderLines } from "@/queries/OpenOrderLines";
import { ProductDetail } from "@/queries/ProductDetail";
import { ProductInsightsBatch } from "@/queries/ProductInsightsBatch";
import { ProductPage as ProductPageQuery } from "@/queries/ProductPage";
import { ProductsById } from "@/queries/ProductsById";
import { ProductSummary } from "@/queries/ProductSummary";
import { PurchaseOrderCount } from "@/queries/PurchaseOrderCount";
import { PurchaseOrderDetail } from "@/queries/PurchaseOrderDetail";
import { PurchaseOrderPage } from "@/queries/PurchaseOrderPage";
import { RestockPage as RestockPageQuery } from "@/queries/RestockPage";
import { rowEntries } from "@/queries/RowEntries";
import { SearchProductStock } from "@/queries/SearchProductStock";
import { StaffEvents } from "@/queries/StaffEvents";
import { StockMovementHistory } from "@/queries/StockMovementHistory";
import { SupplierCount } from "@/queries/SupplierCount";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { SessionProvider } from "@/session/SessionProvider";
import { AppShell } from "@/shell/AppShell";
import { FirstSyncGate } from "@/shell/FirstSync";
import { PrefetchHref } from "@/shell/PrefetchRoute";
import { WindowDragArea } from "@/shell/WindowDragArea";
import { Button } from "@/ui/Button";
import { fromWorkspace } from "@/workspace/fromWorkspace";
import { IdleLock } from "@/workspace/IdleLock";
import { LocalCatalogWitness } from "@/workspace/LocalCatalogWitness";
import { PublishCommands, PublishProvider, publishTarget } from "@/workspace/PublishProvider";
import { ReceiptFormatCommands, ReceiptFormatProvider } from "@/workspace/ReceiptFormatProvider";
import { RecentProductsCommands, RecentProductsProvider } from "@/workspace/RecentProductsProvider";
import { SaleDraftsCommands, SaleDraftsProvider } from "@/workspace/SaleDraftsProvider";
import { LockStaff } from "@/workspace/StaffCommands";
import { StockPolicyCommands, StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { RetrySync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";
import { WorkspaceWarmer } from "@/workspace/WorkspaceWarmer";

const WorkspaceScope = Schema.Struct({ organizationId: OrganizationId, userId: UserId });
const OrganizationRef = Schema.Struct({ id: Schema.String, name: Schema.String });

const WorkspaceMessage = UiSchema.TaggedEnum({
  LandedCommit: { touchedKeys: Schema.Array(ReplicaKey) },
  ChangedInsights: {},
  ChangedHealth: {},
  MovedGeneration: {},
  FailedOpenWorkspace: { message: Schema.String },
  FailedPreloadModule: {},
  ClickedRetryOpenWorkspace: {},
});

class InvalidateTouched extends Command.Service<InvalidateTouched>()(
  "inventory/InvalidateTouched",
  {
    args: { keys: Schema.Array(ReplicaKey) },
    invalidates: ({ keys }) => [...keys.map(Query.Tag), ...rowEntries(keys)],
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

class InvalidateSyncActivity extends Command.Service<InvalidateSyncActivity>()(
  "inventory/InvalidateSyncActivity",
  { invalidates: () => [SyncActivityTag] },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

class ReloadWindow extends Command.Service<ReloadWindow>()("window/ReloadWindow") {
  static readonly layer = this.toLayer(() => Effect.sync(() => window.location.reload()));
}

const invalidate = (keys: ReadonlyArray<ReplicaKey>) => InvalidateTouched.make({ keys });

const syncActivityKey = (health: SyncHealth): string =>
  `${health._tag}:${health._tag === "running" ? (health.syncing ? "1" : "0") : ""}:${health.auth ?? ""}`;

const openFailureCopy = (failure: AsyncResult.Failure<never, CatalogOpenFailure>) =>
  AsyncResult.error(failure).pipe(
    Option.map((error) => error.message),
    Option.getOrElse(() => CATALOG_STORAGE_UNAVAILABLE),
  );

const preloadErrors = Stream.callback<void>((queue) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const onError = (event: Event) => {
        event.preventDefault();
        Queue.offerUnsafe(queue, undefined);
      };
      window.addEventListener("vite:preloadError", onError);
      return onError;
    }),
    (onError) => Effect.sync(() => window.removeEventListener("vite:preloadError", onError)),
  ),
);

const WorkspaceReadyNoDeps = Html.component({
  name: "WorkspaceReady",
  props: Schema.Struct({
    workspace: Schema.String,
    organization: Schema.NullOr(OrganizationRef),
  }),
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { organization, workspace } = h.props;
    return h.div.class("contents").children(
      IdleLock(h, { key: "idle-lock" }),
      LocalCatalogWitness(h, { key: "local-catalog-witness" }),
      StockPolicyProvider(h, {
        key: "stock-policy",
        view: (policy) =>
          ReceiptFormatProvider(h, {
            key: "receipt-format",
            props: { workspace },
            view: (receipt) =>
              RecentProductsProvider(h, {
                key: "recent-products",
                props: { workspace },
                view: (recents) =>
                  SaleDraftsProvider(h, {
                    key: "sale-drafts",
                    props: { workspace },
                    view: (drafts) =>
                      PublishProvider(h, {
                        key: `publish-${organization?.id ?? "none"}`,
                        props: { organization },
                        view: () =>
                          policy.ready && receipt.ready && recents.ready && drafts.ready
                            ? AppShell(h, {
                                key: "shell",
                                slots: {
                                  content: FirstSyncGate(h, {
                                    key: "first-sync",
                                    slots: {
                                      content: WorkspaceWarmer(h, { key: "warmer" }),
                                    },
                                  }),
                                },
                              })
                            : Loading(h),
                      }),
                  }),
              }),
          }),
      }),
    );
  },
});

const WorkspaceReady = Component.provide(WorkspaceReadyNoDeps, [WorkspaceStatus]);

export const WorkspaceNoDeps = Html.component({
  name: "Workspace",
  props: Schema.Struct({ scope: WorkspaceScope }),
  reads: { session: SessionProvider },
  model: Schema.Struct({
    attempt: Schema.Number,
    opened: Schema.Boolean,
    failure: Schema.NullOr(Schema.String),
  }),
  message: WorkspaceMessage,
  restore: false,
}).make({
  init: () => ({ attempt: 0, opened: false, failure: null }),
  update: {
    LandedCommit: ($, { touchedKeys }) => $.run(invalidate(touchedKeys)),
    ChangedInsights: ($) => $.run(invalidate([INSIGHTS_KEY])),
    ChangedHealth: ($) => $.run(InvalidateSyncActivity.make()),
    MovedGeneration: ($) =>
      $.model.opened ? $.run(invalidate([FULL_INVALIDATION_KEY])) : $.evolve({ opened: true }),
    FailedOpenWorkspace: ($, { message }) => $.evolve({ failure: message }),
    FailedPreloadModule: ($) => $.run(ReloadWindow.make()),
    ClickedRetryOpenWorkspace: ($) =>
      $.evolve({ failure: null, attempt: (attempt) => attempt + 1 }),
  },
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
        Stream.mapAccum(
          () => Option.none<number>(),
          (lastRevision, change) => {
            if (Option.isNone(lastRevision)) {
              return [Option.some(change.revision), []] as const;
            }
            const shouldInvalidate =
              change.revision !== lastRevision.value || change.revision === 0;
            return [
              Option.some(change.revision),
              shouldInvalidate ? [WorkspaceMessage.ChangedInsights()] : [],
            ] as const;
          },
        ),
      ),
    ),
    Subscription.make(
      "health",
      fromWorkspace((workspace) => workspace.health).pipe(
        Stream.map(syncActivityKey),
        Stream.changes,
        Stream.drop(1),
        Stream.map(() => WorkspaceMessage.ChangedHealth()),
      ),
    ),
    Subscription.make(
      "generation",
      fromWorkspace((workspace) => workspace.generation).pipe(
        Stream.filter(Option.isSome),
        Stream.map(() => WorkspaceMessage.MovedGeneration()),
      ),
    ),
    Subscription.make(
      "preload-error",
      preloadErrors.pipe(Stream.map(() => WorkspaceMessage.FailedPreloadModule())),
    ),
  ],
  view: (h, model) => {
    if (model.failure !== null) {
      return h.main
        .class("relative flex min-h-svh flex-col items-center justify-center gap-3 p-4 text-sm")
        .children(
          WindowDragArea(h),
          h.p.class("text-destructive").children(model.failure),
          Button(h, { size: "sm", variant: "outline" })
            .on("click", WorkspaceMessage.ClickedRetryOpenWorkspace())
            .children("Try again"),
        );
    }
    if (!model.opened) return Loading(h);
    const workspace = workspaceKeyOf(h.props.scope);
    const organization = publishTarget(h.reads.session);
    return WorkspaceReady(h, {
      key: "ready",
      props: { workspace, organization },
    });
  },
});

const workspaceQueryLayers = Layer.mergeAll(
  Query.layer(),
  Categories.layer,
  CategoryProductCounts.layer,
  InsightsSummary.layer,
  InvoiceCount.layer,
  InvoiceDetail.layer,
  InvoiceHistory.layer,
  InvoicePageQuery.layer,
  InvoiceStaff.layer,
  IssuedInvoices.layer,
  LearnedSupplierIds.layer,
  OpenOrderLines.layer,
  ProductDetail.layer,
  ProductInsightsBatch.layer,
  ProductPageQuery.layer,
  ProductsById.layer,
  ProductSummary.layer,
  PurchaseOrderCount.layer,
  PurchaseOrderDetail.layer,
  PurchaseOrderPage.layer,
  RestockPageQuery.layer,
  SearchProductStock.layer,
  StaffEvents.layer,
  StockMovementHistory.layer,
  SupplierCount.layer,
  Suppliers.layer,
  SyncActivity.layer,
);

export const Workspace = Component.provide(
  WorkspaceNoDeps,
  {
    key: (props, model) => ({ scope: props.scope, attempt: model.attempt }),
    layer: ({ scope }) =>
      Layer.mergeAll(
        InvalidateTouched.layer,
        InvalidateSyncActivity.layer,
        ReloadWindow.layer,
        RetrySync.layer,
        LockStaff.layer,
        PrefetchHref.layer,
        ExportBuyList.layer,
        FinishOrder.layer,
        DeleteProduct.layer,
        CreateCategory.layer,
        UpdateCategory.layer,
        DeleteCategory.layer,
        DeleteSupplier.layer,
        ...SaleDraftsCommands,
        ...PublishCommands,
        ...StockPolicyCommands,
        ...ReceiptFormatCommands,
        ...RecentProductsCommands,
      ).pipe(
        Layer.provideMerge(workspaceQueryLayers),
        Layer.provideMerge(InventoryWorkspace.layer(scope)),
      ),
  },
  {
    onFailure: (failure) =>
      WorkspaceMessage.FailedOpenWorkspace({ message: openFailureCopy(failure) }),
  },
);
