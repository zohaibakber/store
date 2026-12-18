import { OrganizationId, UserId } from "@store/contracts";
import {
  FULL_INVALIDATION_KEY,
  INSIGHTS_KEY,
  ReplicaKey,
  type SyncHealth,
} from "@store/contracts/replica";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Component, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loading, PageLoading } from "@/components/Loading";
import { SyncActivityTag } from "@/domain/ReplicaTags";
import { workspaceKeyOf } from "@/domain/WorkspaceKey";
import { CATALOG_STORAGE_UNAVAILABLE, type CatalogOpenFailure } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import {
  HomePage,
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
import { Categories } from "@/queries/Categories";
import { CategoryProductCounts } from "@/queries/CategoryProductCounts";
import { InsightsSummary } from "@/queries/InsightsSummary";
import { InvoiceCount } from "@/queries/InvoiceCount";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { InvoiceHistory } from "@/queries/InvoiceHistory";
import { InvoicePage as InvoicePageQuery } from "@/queries/InvoicePage";
import { InvoiceStaff } from "@/queries/InvoiceStaff";
import { IssuedInvoices } from "@/queries/IssuedInvoices";
import { OpenOrderLines } from "@/queries/OpenOrderLines";
import { ProductDetail } from "@/queries/ProductDetail";
import { ProductInsight } from "@/queries/ProductInsight";
import { ProductPage as ProductPageQuery } from "@/queries/ProductPage";
import { ProductSummary } from "@/queries/ProductSummary";
import { PurchaseOrderCount } from "@/queries/PurchaseOrderCount";
import { PurchaseOrderDetail } from "@/queries/PurchaseOrderDetail";
import { PurchaseOrderPage } from "@/queries/PurchaseOrderPage";
import { RestockPage as RestockPageQuery } from "@/queries/RestockPage";
import { rowEntries } from "@/queries/RowEntries";
import { StockMovementHistory } from "@/queries/StockMovementHistory";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { AppShell } from "@/shell/AppShell";
import { FirstSyncGate } from "@/shell/FirstSync";
import { RouteError } from "@/shell/RouteError";
import { StaffRouteGuard } from "@/shell/StaffRouteGuard";
import { WindowTitleBar } from "@/shell/TitleBar";
import { Button } from "@/ui/Button";
import { fromWorkspace } from "@/workspace/fromWorkspace";
import { IdleLock } from "@/workspace/IdleLock";
import { LocalCatalogWitness, ReadLocalCatalog } from "@/workspace/LocalCatalogWitness";
import {
  DiscardPublishOffer,
  LoadPublishOffer,
  PublishProvider,
  publishTarget,
  StartPublishMove,
} from "@/workspace/PublishProvider";
import {
  LoadReceiptFormat,
  ReceiptFormatProvider,
  SaveReceiptFormat,
} from "@/workspace/ReceiptFormatProvider";
import {
  LoadRecentProducts,
  RecentProductsProvider,
  SaveRecentProducts,
} from "@/workspace/RecentProductsProvider";
import { RoutePrefetcher } from "@/workspace/RoutePrefetcher";
import {
  ClearSaleDrafts,
  GenerateSaleDraftId,
  LoadParkedSaleDrafts,
  ReleaseSaleDrafts,
  TakeOverSaleDraft,
  LoadSaleDrafts,
  SaleDraftsProvider,
  SaveSaleDrafts,
} from "@/workspace/SaleDraftsProvider";
import { LockStaff } from "@/workspace/StaffCommands";
import {
  LoadStockPolicy,
  SaveStockPolicy,
  StockPolicyProvider,
} from "@/workspace/StockPolicyProvider";
import { RetrySync, WakeSync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

export const WorkspaceScope = Schema.Struct({ organizationId: OrganizationId, userId: UserId });

export const WorkspaceMessage = UiSchema.TaggedEnum({
  LandedCommit: { touchedKeys: Schema.Array(ReplicaKey) },
  ChangedInsights: {},
  ChangedHealth: {},
  MovedGeneration: {},
  FailedOpenWorkspace: { message: Schema.String },
  FailedPreloadModule: {},
  ClickedRetryOpenWorkspace: {},
  ClickedRetryPage: {},
});

export class InvalidateTouched extends Command.Service<InvalidateTouched>()(
  "inventory/InvalidateTouched",
  {
    args: { keys: Schema.Array(ReplicaKey) },
    invalidates: ({ keys }) => [...keys.map(Query.Tag), ...rowEntries(keys)],
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

export class InvalidateSyncActivity extends Command.Service<InvalidateSyncActivity>()(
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
  Option.match(Cause.findErrorOption(failure.cause), {
    onNone: () => CATALOG_STORAGE_UNAVAILABLE,
    onSome: (error) => error.message,
  });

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

export const WorkspaceNoDeps = Html.component({
  name: "Workspace",
  props: Schema.Struct({ scope: WorkspaceScope, route: AppRoute }),
  reads: { session: SessionProvider },
  model: Schema.Struct({
    attempt: Schema.Number,
    pageAttempt: Schema.Number,
    opened: Schema.Boolean,
    failure: Schema.NullOr(Schema.String),
  }),
  message: WorkspaceMessage,
}).make({
  init: () => ({ attempt: 0, pageAttempt: 0, opened: false, failure: null }),
  update: ($, message) =>
    WorkspaceMessage.match(message, {
      LandedCommit: ({ touchedKeys }) => $.run(invalidate(touchedKeys)),
      ChangedInsights: () => $.run(invalidate([INSIGHTS_KEY])),
      ChangedHealth: () => $.run(InvalidateSyncActivity.make()),
      MovedGeneration: () =>
        $.model.opened ? $.run(invalidate([FULL_INVALIDATION_KEY])) : $.evolve({ opened: true }),
      FailedOpenWorkspace: ({ message }) => $.evolve({ failure: message }),
      FailedPreloadModule: () => $.run(ReloadWindow.make()),
      ClickedRetryOpenWorkspace: () =>
        $.evolve({ failure: null, attempt: (attempt) => attempt + 1 }),
      ClickedRetryPage: () => $.evolve({ pageAttempt: (attempt) => attempt + 1 }),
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
          WindowTitleBar(h),
          h.p.class("text-destructive").children(model.failure),
          Button(h, { size: "sm", variant: "outline" })
            .on("click", WorkspaceMessage.ClickedRetryOpenWorkspace())
            .children("Try again"),
        );
    }
    if (!model.opened) return Loading(h);
    const workspace = workspaceKeyOf(h.props.scope);
    const organization = publishTarget(h.reads.session);
    const fallback = (result: AsyncResult.AsyncResult<unknown, unknown>) =>
      result._tag === "Failure"
        ? RouteError(h, {
            error: Cause.squash(result.cause),
            onRetry: WorkspaceMessage.ClickedRetryPage(),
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
      (route: R): V =>
        Page(h, {
          fallback,
          key: `${AppRoute.printPath(route)}:${model.pageAttempt}`,
          props: { route },
        });
    const pages = AppRoute.match(h.props.route, {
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
    return WorkspaceStatus(h, {
      key: "status",
      view: () =>
        h.div.class("contents").children(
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
                                    props: { route: h.props.route },
                                    slots: {
                                      content: StaffRouteGuard(h, {
                                        key: "staff-guard",
                                        props: { route: h.props.route },
                                        slots: {
                                          content: FirstSyncGate(h, {
                                            key: "first-sync",
                                            slots: {
                                              content: h.div
                                                .class("contents")
                                                .children(
                                                  RoutePrefetcher(h, { key: "prefetch" }),
                                                  pages,
                                                ),
                                            },
                                          }),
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
        ),
    });
  },
});

export const Workspace = Component.provide(
  WorkspaceNoDeps,
  {
    key: (props, model) => ({ scope: props.scope, attempt: model.attempt }),
    layer: ({ scope }) =>
      Layer.mergeAll(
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
        OpenOrderLines.layer,
        ProductDetail.layer,
        ProductInsight.layer,
        ProductPageQuery.layer,
        ProductSummary.layer,
        PurchaseOrderCount.layer,
        PurchaseOrderDetail.layer,
        PurchaseOrderPage.layer,
        RestockPageQuery.layer,
        StockMovementHistory.layer,
        Suppliers.layer,
        SyncActivity.layer,
        InvalidateTouched.layer,
        InvalidateSyncActivity.layer,
        ReloadWindow.layer,
        RetrySync.layer,
        WakeSync.layer,
        LockStaff.layer,
        ReadLocalCatalog.layer,
        LoadSaleDrafts.layer,
        GenerateSaleDraftId.layer,
        LoadParkedSaleDrafts.layer,
        TakeOverSaleDraft.layer,
        ReleaseSaleDrafts.layer,
        SaveSaleDrafts.layer,
        ClearSaleDrafts.layer,
        LoadPublishOffer.layer,
        StartPublishMove.layer,
        DiscardPublishOffer.layer,
        LoadStockPolicy.layer,
        SaveStockPolicy.layer,
        LoadReceiptFormat.layer,
        SaveReceiptFormat.layer,
        LoadRecentProducts.layer,
        SaveRecentProducts.layer,
      ).pipe(Layer.provideMerge(InventoryWorkspace.layer(scope))),
  },
  {
    onFailure: (failure) =>
      WorkspaceMessage.FailedOpenWorkspace({ message: openFailureCopy(failure) }),
  },
);
