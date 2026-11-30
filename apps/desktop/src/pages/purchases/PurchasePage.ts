import { Command, Component, Head, Router, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { PackageReceiveIcon } from "@hugeicons/core-free-icons";
import {
  canMovePurchaseOrder,
  isPurchaseOrderOpen,
  PurchaseOrderId,
  type PurchaseOrder,
} from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { DetailLoadError } from "@/components/DetailLoadError";
import { DetailNotFound } from "@/components/DetailNotFound";
import { Icon } from "@/components/Icon";
import {
  PageAction,
  PageContent,
  PageHeader,
  PageHeading,
  PageLayout,
} from "@/components/PageLayout";
import {
  formatOrderNumber,
  orderProgress,
  orderUnits,
  PROGRESS_META,
  UNKNOWN_SUPPLIER,
} from "@/components/purchases/presentation";
import { ShortcutButton } from "@/components/ShortcutButton";
import { ToneBadge } from "@/components/StatusBadge";
import { replicaTags } from "@/domain/ReplicaTags";
import { titleOf } from "@/domain/RouteMeta";
import { failureSurface } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { formatCount } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { DeliveriesCard, LinesCard } from "@/purchases/OrderCards";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { ReceiveDeliveryLayer, ReceiveDeliverySheet } from "@/purchases/ReceiveDeliverySheet";
import { SendOrderAction, SendOrderLayer } from "@/purchases/SendOrder";
import { ProductsById } from "@/queries/ProductsById";
import { PurchaseOrderDetail } from "@/queries/PurchaseOrderDetail";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import { Toast, ToastProvider } from "@/ui/Toast";

const Closing = Schema.Literals(["close", "cancel"]);
type Closing = typeof Closing.Type;

const PurchasePageMessage = UiSchema.TaggedEnum({
  ClickedClose: {},
  RequestedCloseDialog: {},
  ClickedConfirmClose: { id: PurchaseOrderId, closing: Closing, number: Schema.String },
  SucceededFinishOrder: { title: Schema.String },
  FailedFinishOrder: { message: Schema.String },
  RequestedReceive: {},
  RequestedCloseReceive: {},
});

const finishOrder = (kind: Closing) =>
  class FinishOrder extends Command.Service<FinishOrder>()(
    kind === "close" ? "purchases/CloseOrder" : "purchases/CancelOrder",
    {
      args: { id: PurchaseOrderId, number: Schema.String },
      success: PurchasePageMessage,
      invalidates: () => replicaTags(entityKey("purchaseOrder")),
    },
  ) {
    static readonly layer = this.toLayer(
      Effect.map(
        InventoryWorkspace,
        ({ command }) =>
          ({ id, number }) =>
            command((store) => store(kind === "close" ? "CloseOrder" : "CancelOrder", { id })).pipe(
              Effect.match({
                onFailure: (failure) =>
                  PurchasePageMessage.FailedFinishOrder({
                    message: failureSurface(failure).message,
                  }),
                onSuccess: () =>
                  PurchasePageMessage.SucceededFinishOrder({
                    title:
                      kind === "close" ? `Order ${number} closed` : `Order ${number} cancelled`,
                  }),
              }),
            ),
      ),
    );
  };

class CloseOrder extends finishOrder("close") {}
class CancelOrder extends finishOrder("cancel") {}

const PurchaseRoute = AppRoute.subset(["Purchase"]);

const backToPurchases = <M>(h: Html.H<M>) =>
  Button(h, {
    element: h.a.attr("href", AppRoute.print(AppRoute.Purchases({ search: {} }))),
    size: "sm",
    variant: "outline",
  }).children("Back to purchases");

export const PurchasePageNoDeps = Html.component({
  name: "PurchasePage",
  props: Schema.Struct({ route: PurchaseRoute }),
  model: Schema.Struct({ confirming: Schema.Boolean }),
  message: PurchasePageMessage,
  reads: { session: SessionProvider },
  queries: {
    detail: {
      query: PurchaseOrderDetail,
      args: ({ props }) => ({ id: props.route.params.orderId }),
    },
    suppliers: { query: Suppliers, args: () => ({}) },
    activity: { query: SyncActivity, args: () => ({}) },
  },
}).make({
  init: () => ({ confirming: false }),
  update: ($, message) => {
    const { route } = $.props;
    const patch = (receive: true | undefined) =>
      $.run(Router.patchSearch(AppRoute, route, { receive }).pipe(Command.asNoop));
    return PurchasePageMessage.match(message, {
      ClickedClose: () => $.evolve({ confirming: true }),
      RequestedCloseDialog: () => $.evolve({ confirming: false }),
      ClickedConfirmClose: ({ closing, id, number }) =>
        $.evolve({ confirming: false }).run(
          closing === "close" ? CloseOrder.make({ id, number }) : CancelOrder.make({ id, number }),
        ),
      SucceededFinishOrder: ({ title }) =>
        $.send(ToastProvider, Toast.success({ id: "order-finished", title })),
      FailedFinishOrder: ({ message: title }) =>
        $.send(ToastProvider, Toast.error({ id: "order-finish-failed", title })),
      RequestedReceive: () => {
        const order = Option.flatMapNullishOr(
          AsyncResult.value($.queries.detail),
          ({ order }) => order,
        );
        const gate = purchasingGateOf($.reads.session.workspace, $.queries.activity);
        return Option.isSome(order) &&
          !gate.blocked &&
          isPurchaseOrderOpen(order.value.status) &&
          order.value.items.length > 0
          ? patch(true)
          : $.model;
      },
      RequestedCloseReceive: () => patch(undefined),
    });
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([{ key: "r", message: PurchasePageMessage.RequestedReceive() }]),
  ],
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h, model) =>
    AsyncResult.match(h.queries.detail, {
      onInitial: () => h.div.attr("aria-busy", "true"),
      onFailure: ({ cause }) =>
        DetailLoadError(h, { error: cause, subject: "order", children: [backToPurchases(h)] }),
      onSuccess: ({ value: { deliveries, order } }) => {
        if (order === null) {
          return DetailNotFound(h, { title: "Order not found", children: [backToPurchases(h)] });
        }
        const suppliers = Option.getOrElse(AsyncResult.value(h.queries.suppliers), () => []);
        const supplier = suppliers.find(({ id }) => id === order.supplierId) ?? null;
        const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
        const open = isPurchaseOrderOpen(order.status);
        const canMove = (to: PurchaseOrder["status"]) =>
          !gate.blocked && order.status !== to && canMovePurchaseOrder(order.status, to);
        const canSend = canMove("sent");
        const canReceive = !gate.blocked && open && order.items.length > 0;
        const units = orderUnits(order.items);
        const number = formatOrderNumber(order.orderNumber);
        const closing: Closing = units.received > 0 ? "close" : "cancel";
        const canClose = canMove(closing === "close" ? "closed" : "cancelled");
        const workspace = h.reads.session.workspace;
        const storeName = workspace._tag === "Organization" ? workspace.organization.name : null;
        const supplierName = supplier?.name ?? UNKNOWN_SUPPLIER;
        const details = [
          ...(supplier?.phone ? [supplier.phone] : []),
          `Created ${formatDate(order.createdAt)}`,
          ...(order.sentAt === null ? [] : [`Sent ${formatDate(order.sentAt)}`]),
          ...(order.expectedAt === null ? [] : [`Expected ${formatDate(order.expectedAt)}`]),
        ].join(" · ");
        return PageLayout(h).children(
          PageHeader(h).children(
            h.div
              .class("flex min-w-0 flex-col gap-1")
              .children(
                h.div
                  .class("flex min-w-0 items-center gap-2")
                  .children(
                    PageHeading(h).children(
                      "Order ",
                      h.span.class("tabular-nums").children(number),
                    ),
                    ToneBadge(h, PROGRESS_META[orderProgress(order)]),
                  ),
                h.p
                  .class(
                    "flex min-w-0 flex-wrap gap-x-1 text-sm text-muted-foreground tabular-nums",
                  )
                  .children(
                    h.span
                      .class("max-w-full truncate")
                      .attr("title", supplierName)
                      .children(supplierName),
                    h.span.class("max-w-full truncate").children(`· ${details}`),
                  ),
              ),
            open &&
              PageAction(h).children(
                Button(h, { size: "sm", variant: "outline" })
                  .disabled(!canClose)
                  .on("click", PurchasePageMessage.ClickedClose())
                  .children("Close"),
                ShortcutButton(h, {
                  children: [Icon(h, PackageReceiveIcon).attr("aria-hidden", "true"), "Receive"],
                  disabled: !canReceive,
                  key: "receive",
                  label: "Receive delivery",
                  onClick: PurchasePageMessage.RequestedReceive(),
                  shortcut: "R",
                  variant: canSend ? "outline" : "default",
                }),
                SendOrderAction(h, {
                  key: "send",
                  props: { active: true, canMarkSent: canSend, order, storeName, supplier },
                }),
              ),
          ),
          AlertDialog(h, {
            key: "confirm",
            props: { open: model.confirming },
            onEmit: {
              RequestedOpen: () => undefined,
              RequestedClose: () => PurchasePageMessage.RequestedCloseDialog(),
              Settled: () => undefined,
            },
            view: (dialog) =>
              h.div(
                AlertDialogPopup(h, dialog, {
                  children: [
                    AlertDialogHeader(h).children(
                      AlertDialogTitle(h, dialog).children(`Close order ${number}?`),
                      AlertDialogDescription(h, dialog).children(
                        closing === "cancel"
                          ? "Nothing was received, so the order is cancelled. It keeps its number and can no longer be changed or received."
                          : units.received < units.ordered
                            ? `${formatCount(units.ordered - units.received, "unit")} not yet received will no longer count as on order.`
                            : "Everything on this order has been received.",
                      ),
                    ),
                    AlertDialogFooter(h).children(
                      dialog
                        .initialFocus(
                          Button(h, { element: dialog.close(h.button), variant: "ghost" }),
                        )
                        .children("Keep order"),
                      Button(h)
                        .on(
                          "click",
                          PurchasePageMessage.ClickedConfirmClose({
                            closing,
                            id: order.id,
                            number,
                          }),
                        )
                        .children("Close order"),
                    ),
                  ],
                }),
              ),
          }),
          h.props.route.search.receive === true &&
            canReceive &&
            ReceiveDeliverySheet(h, {
              key: "receive-sheet",
              props: { order, supplier },
              onEmit: { RequestedClose: () => PurchasePageMessage.RequestedCloseReceive() },
            }),
          PageContent(h).children(
            PurchasingGateNotice(h, gate),
            order.note
              ? h.p.class("text-sm whitespace-pre-wrap text-muted-foreground").children(order.note)
              : null,
            LinesCard(h, order),
            DeliveriesCard(h, { deliveries, open, order }),
          ),
        );
      },
    }),
});

export const PurchasePage = PurchasePageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      PurchaseOrderDetail.layer,
      Suppliers.layer,
      SyncActivity.layer,
      ProductsById.layer,
      CloseOrder.layer,
      CancelOrder.layer,
      SendOrderLayer,
      ReceiveDeliveryLayer,
    ),
  ),
);
