import {
  ArrowDown01Icon,
  Copy01Icon,
  Pdf01Icon,
  SentIcon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import { formatInvoiceNumber, PurchaseOrder, PurchaseOrderId, Supplier } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import { formatPrice } from "@store/services/format";
import {
  purchaseOrderCostTotal,
  purchaseOrderText,
  whatsAppLink,
  type WhatsAppLink,
} from "@store/services/purchasing";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { ShortcutButton } from "@/components/ShortcutButton";
import { replicaTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { formatDate } from "@/lib/format-date";
import { ShellClient } from "@/platform/ShellClient";
import {
  byProductName,
  formatLineQuantity,
  formatOrderNumber,
  UNKNOWN_SUPPLIER,
} from "@/purchases/presentation";
import { Button } from "@/ui/Button";
import { Group, GroupSeparator } from "@/ui/Group";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuSeparator } from "@/ui/Menu";
import { Toast, ToastProvider } from "@/ui/Toast";

const Delivery = Schema.Literals(["whatsapp", "copy"]);
type Delivery = typeof Delivery.Type;

const MenuValue = Schema.Literals(["whatsapp", "copy", "pdf", "mark-sent"]);
const isMenuValue = Schema.is(MenuValue);

const SendOrderMessage = UiSchema.TaggedEnum({
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
  PickedMenuItem: { value: MenuValue },
  ClickedPrimary: {},
  SucceededHandOff: { delivery: Delivery },
  FailedHandOff: { message: Schema.String },
  SucceededSendOrder: { title: Schema.String, description: Schema.optional(Schema.String) },
  FailedSendOrder: { message: Schema.String },
  SucceededSavePdf: { fileName: Schema.String },
  FailedSavePdf: { message: Schema.String },
  FinishedSavePdf: {},
});

const ORDER_TEXT_FORMAT = { date: formatDate, quantity: formatLineQuantity };

const deliveryFailure = (delivery: Delivery) =>
  delivery === "whatsapp" ? "Could not open WhatsApp." : "Could not copy the order.";

const deliveryDone = (delivery: Delivery) =>
  delivery === "whatsapp" ? "Order opened in WhatsApp" : "Order text copied";

const whatsAppUnavailable = (link: WhatsAppLink): string | null => {
  switch (link._tag) {
    case "Ready":
      return null;
    case "NoPhone":
      return "This supplier has no WhatsApp number.";
    case "TooLong":
      return "This order is too long for a WhatsApp link.";
  }
};

const primaryHint = (delivery: Delivery, draft: boolean, unavailable: string | null) =>
  delivery === "whatsapp"
    ? draft
      ? "Send on WhatsApp and mark as sent"
      : "Send again on WhatsApp"
    : unavailable === null
      ? "Copy the order text"
      : `${unavailable} Copy the order text instead`;

class HandOffOrder extends Command.Service<HandOffOrder>()("purchases/HandOffOrder", {
  args: { delivery: Delivery, text: Schema.String, url: Schema.NullOr(Schema.String) },
  success: SendOrderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => ({ delivery, text, url }) => {
      const handOff =
        delivery === "whatsapp" && url !== null
          ? shell.ShareOpenExternal({ url })
          : shell.ShareCopyText({ text });
      return handOff.pipe(
        Effect.match({
          onFailure: () => SendOrderMessage.FailedHandOff({ message: deliveryFailure(delivery) }),
          onSuccess: () => SendOrderMessage.SucceededHandOff({ delivery }),
        }),
      );
    }),
  );
}

class SavePurchaseOrderPdf extends Command.Service<SavePurchaseOrderPdf>()(
  "purchases/SavePurchaseOrderPdf",
  { args: { fileStem: Schema.String }, success: SendOrderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ fileStem }) =>
          shell.ShareSavePdf({ fileStem }).pipe(
            Effect.match({
              onFailure: () =>
                SendOrderMessage.FailedSavePdf({ message: "Could not save the PDF." }),
              onSuccess: (outcome) => {
                switch (outcome._tag) {
                  case "saved":
                    return SendOrderMessage.SucceededSavePdf({ fileName: outcome.fileName });
                  case "failed":
                    return SendOrderMessage.FailedSavePdf({ message: outcome.message });
                  case "printed":
                  case "cancelled":
                    return SendOrderMessage.FinishedSavePdf();
                }
              },
            }),
          ),
    ),
  );
}

export class SendOrder extends Command.Service<SendOrder>()("purchases/SendOrder", {
  args: {
    id: PurchaseOrderId,
    title: Schema.String,
    description: Schema.optional(Schema.String),
  },
  success: SendOrderMessage,
  invalidates: () => replicaTags(entityKey("purchaseOrder")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ description, id, title }) =>
          command((store) => store("SendOrder", { id })).pipe(
            Effect.match({
              onFailure: (failure) =>
                SendOrderMessage.FailedSendOrder({ message: failureCopy(failure) }),
              onSuccess: () => SendOrderMessage.SucceededSendOrder({ description, title }),
            }),
          ),
    ),
  );
}

const shareOf = (props: {
  readonly order: PurchaseOrder;
  readonly storeName: string | null;
  readonly supplier: Supplier | null;
}) => {
  const lines = [...props.order.items].sort(byProductName);
  const text = purchaseOrderText({
    format: ORDER_TEXT_FORMAT,
    lines,
    order: props.order,
    storeName: props.storeName,
    supplier: props.supplier ?? undefined,
  });
  return { lines, link: whatsAppLink(props.supplier?.phone, text), text };
};

const MENU_ITEM_LABEL = {
  whatsapp: "Send on WhatsApp",
  copy: "Copy order text",
  pdf: "Save as PDF",
  "mark-sent": "Mark as sent",
} as const;

export const SendOrderActionNoDeps = Html.component({
  name: "SendOrderAction",
  props: Schema.Struct({
    active: Schema.Boolean,
    canMarkSent: Schema.Boolean,
    order: PurchaseOrder,
    storeName: Schema.NullOr(Schema.String),
    supplier: Schema.NullOr(Supplier),
  }),
  model: Schema.Struct({ busy: Schema.Boolean, menuOpen: Schema.Boolean }),
  message: SendOrderMessage,
}).make({
  init: () => ({ busy: false, menuOpen: false }),
  update: ($, message) => {
    const { canMarkSent, order } = $.props;
    const { lines, link, text } = shareOf($.props);
    const draft = order.status === "draft";
    const canShare = lines.length > 0 && !$.model.busy;
    const canDeliver = canShare && (!draft || canMarkSent);
    const primary: Delivery = link._tag === "Ready" ? "whatsapp" : "copy";
    const markedSent = `Order ${formatOrderNumber(order.orderNumber)} marked as sent`;
    const fail = (title: string) =>
      $.evolve({ busy: false }).send(ToastProvider, Toast.error({ id: "send-order", title }));
    return SendOrderMessage.match(message, {
      RequestedOpenMenu: () => $.evolve({ menuOpen: true }),
      RequestedCloseMenu: () => $.evolve({ menuOpen: false }),
      PickedMenuItem: ({ value }) => {
        const closed = $.evolve({ menuOpen: false });
        const busy = closed.evolve({ busy: true });
        const url = link._tag === "Ready" ? link.url : null;
        switch (value) {
          case "whatsapp":
          case "copy":
            return canDeliver
              ? busy.run(HandOffOrder.make({ delivery: value, text, url }))
              : closed;
          case "pdf":
            return canShare
              ? busy.run(
                  SavePurchaseOrderPdf.make({
                    fileStem: `order-${formatInvoiceNumber(order.orderNumber)}`,
                  }),
                )
              : closed;
          case "mark-sent":
            return canDeliver && draft
              ? busy.run(SendOrder.make({ id: order.id, title: markedSent }))
              : closed;
        }
      },
      ClickedPrimary: () =>
        canDeliver
          ? $.evolve({ busy: true }).run(
              HandOffOrder.make({
                delivery: primary,
                text,
                url: link._tag === "Ready" ? link.url : null,
              }),
            )
          : $.model,
      SucceededHandOff: ({ delivery }) =>
        draft
          ? $.run(
              SendOrder.make({
                description: markedSent,
                id: order.id,
                title: deliveryDone(delivery),
              }),
            )
          : $.evolve({ busy: false }).send(
              ToastProvider,
              Toast.success({ id: "send-order", title: deliveryDone(delivery) }),
            ),
      FailedHandOff: ({ message: title }) => fail(title),
      SucceededSendOrder: ({ description, title }) =>
        $.evolve({ busy: false }).send(
          ToastProvider,
          Toast.success({ description, id: "send-order", title }),
        ),
      FailedSendOrder: ({ message: title }) => fail(title),
      SucceededSavePdf: ({ fileName }) =>
        $.evolve({ busy: false }).send(
          ToastProvider,
          Toast.success({ id: "order-pdf", title: `Saved ${fileName}` }),
        ),
      FailedSavePdf: ({ message: title }) =>
        $.evolve({ busy: false }).send(ToastProvider, Toast.error({ id: "order-pdf", title })),
      FinishedSavePdf: () => $.evolve({ busy: false }),
    });
  },
  subscriptions: ({ model, props }) =>
    props.active && !model.menuOpen
      ? [HtmlSubscription.shortcuts([{ key: "s", message: SendOrderMessage.ClickedPrimary() }])]
      : [],
  view: (h, model) => {
    const { canMarkSent, order, storeName, supplier } = h.props;
    const { lines, link } = shareOf(h.props);
    const unavailable = whatsAppUnavailable(link);
    const draft = order.status === "draft";
    const hasLines = lines.length > 0;
    const canShare = hasLines && !model.busy;
    const canDeliver = canShare && (!draft || canMarkSent);
    const primary: Delivery = link._tag === "Ready" ? "whatsapp" : "copy";
    const variant = draft ? "default" : "outline";
    const total = purchaseOrderCostTotal(order, lines);
    const items = [
      {
        value: "whatsapp",
        label: MENU_ITEM_LABEL.whatsapp,
        disabled: !canDeliver || link._tag !== "Ready",
      },
      { value: "copy", label: MENU_ITEM_LABEL.copy, disabled: !canDeliver },
      { value: "pdf", label: MENU_ITEM_LABEL.pdf, disabled: !canShare },
      ...(draft
        ? [{ value: "mark-sent", label: MENU_ITEM_LABEL["mark-sent"], disabled: !canDeliver }]
        : []),
    ];
    return h.div.class("contents").children(
      Group(h).children(
        ShortcutButton(h, {
          children: [
            Icon(h, primary === "whatsapp" ? WhatsappIcon : Copy01Icon).attr("aria-hidden", "true"),
            primary === "whatsapp" ? "Send" : "Copy order",
          ],
          disabled: !canDeliver,
          key: "send-primary",
          label: hasLines ? primaryHint(primary, draft, unavailable) : "Add a line before sending",
          loading: model.busy,
          onClick: SendOrderMessage.ClickedPrimary(),
          shortcut: "S",
          variant,
        }),
        GroupSeparator(h),
        Menu(h, {
          key: "more",
          props: { align: "end", items, open: model.menuOpen },
          onEmit: {
            RequestedOpen: () => SendOrderMessage.RequestedOpenMenu(),
            RequestedClose: () => SendOrderMessage.RequestedCloseMenu(),
            Picked: ({ value }) =>
              isMenuValue(value) ? SendOrderMessage.PickedMenuItem({ value }) : undefined,
            Highlighted: () => undefined,
            RequestedQuery: () => undefined,
            Settled: () => undefined,
          },
          view: (menu) =>
            h.div.children(
              menu
                .trigger({
                  element: Button(h, { size: "icon-sm", variant })
                    .attr("aria-label", "More ways to send")
                    .disabled(!canShare),
                })
                .children(Icon(h, ArrowDown01Icon).attr("aria-hidden", "true")),
              MenuPopup(h, menu, {
                children: [
                  MenuGroup(h, menu, { group: "deliver" }).children(
                    unavailable !== null &&
                      MenuGroupLabel(h, menu, { group: "deliver" }).children(unavailable),
                    MenuItem(h, menu, { value: "whatsapp" }).children(
                      Icon(h, WhatsappIcon).attr("aria-hidden", "true"),
                      MENU_ITEM_LABEL.whatsapp,
                    ),
                    MenuItem(h, menu, { value: "copy" }).children(
                      Icon(h, Copy01Icon).attr("aria-hidden", "true"),
                      MENU_ITEM_LABEL.copy,
                    ),
                    MenuItem(h, menu, { value: "pdf" }).children(
                      Icon(h, Pdf01Icon).attr("aria-hidden", "true"),
                      MENU_ITEM_LABEL.pdf,
                    ),
                  ),
                  ...(draft
                    ? [
                        MenuSeparator(h, menu),
                        MenuItem(h, menu, { value: "mark-sent" }).children(
                          Icon(h, SentIcon).attr("aria-hidden", "true"),
                          MENU_ITEM_LABEL["mark-sent"],
                        ),
                      ]
                    : []),
                ],
              }),
            ),
        }),
      ),
      h.div
        .attr("data-print-root", "")
        .class(
          "hidden bg-background text-sm text-foreground print:absolute print:top-0 print:left-0 print:block print:w-full",
        )
        .children(
          h.div.class("flex flex-col gap-4").children(
            h.div
              .class("flex items-start justify-between gap-4")
              .children(
                h.div
                  .class("flex flex-col gap-1")
                  .children(
                    h.p
                      .class("text-lg font-medium")
                      .children(
                        "Purchase order ",
                        h.span.class("tabular-nums").children(formatOrderNumber(order.orderNumber)),
                      ),
                    storeName !== null && h.p.children(storeName),
                  ),
                h.div
                  .class("flex flex-col gap-1 text-end tabular-nums")
                  .children(
                    h.p.children(formatDate(order.createdAt)),
                    order.expectedAt !== null &&
                      h.p.children(`Expected ${formatDate(order.expectedAt)}`),
                  ),
              ),
            h.p.children(
              h.span.class("text-muted-foreground").children("To "),
              h.span.class("font-medium").children(supplier?.name ?? UNKNOWN_SUPPLIER),
              supplier?.phone
                ? h.span.class("tabular-nums").children(` · ${supplier.phone}`)
                : null,
            ),
            h.table.class("w-full border-collapse text-start").children(
              h.thead.children(
                h.tr
                  .class("border-b text-muted-foreground")
                  .children(
                    h.th.class("w-8 py-1 text-start font-medium").children("#"),
                    h.th.class("py-1 text-start font-medium").children("Product"),
                    h.th.class("w-32 py-1 text-end font-medium").children("Quantity"),
                    h.th.class("w-32 py-1 text-end font-medium").children("Pack cost"),
                  ),
              ),
              h.tbody.children(
                lines.map((line, index) =>
                  h.tr
                    .key(line.id)
                    .class("break-inside-avoid border-b")
                    .children(
                      h.td.class("py-1 tabular-nums").children(String(index + 1)),
                      h.td.class("py-1").children(line.productName),
                      h.td.class("py-1 text-end tabular-nums").children(formatLineQuantity(line)),
                      h.td
                        .class("py-1 text-end tabular-nums")
                        .children(line.packCost === null ? "" : formatPrice(line.packCost)),
                    ),
                ),
              ),
            ),
            total !== null &&
              h.p
                .class("text-end text-base font-medium tabular-nums")
                .children(`Total ${formatPrice(total)}`),
            order.note ? h.p.class("whitespace-pre-wrap").children(order.note) : null,
          ),
        ),
    );
  },
});

export const SendOrderAction = SendOrderActionNoDeps.pipe(
  Component.provide([HandOffOrder.layer, SavePurchaseOrderPdf.layer, SendOrder.layer]),
);
