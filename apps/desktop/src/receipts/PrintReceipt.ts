import { InvoiceId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Number from "effect/Number";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PrintPage, SavePdfOutcome } from "@/host/share";
import { ReceiptPaper, receiptStoreName, RollWidth } from "@/lib/receipt-format";
import { ShellClient } from "@/platform/ShellClient";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { receiptOf } from "@/receipts/receipt";
import { ReceiptSheet } from "@/receipts/ReceiptSheet";
import { SessionProvider } from "@/session/SessionProvider";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ReceiptFormatProvider } from "@/workspace/ReceiptFormatProvider";

export const ReceiptOutput = Schema.Literals(["printer", "pdf"]);
export type ReceiptOutput = typeof ReceiptOutput.Type;

const MM_PER_PX = 25.4 / 96;
const ROLL_SLACK_MM = 2;
const rollHeight = Number.clamp({ minimum: 20, maximum: 5000 });

const rollHeightMm = (sheet: HTMLElement) =>
  rollHeight(Math.ceil(sheet.getBoundingClientRect().height * MM_PER_PX) + ROLL_SLACK_MM);

export const MeasureReceiptSheet = Mount.make(
  "MeasureReceiptSheet",
  { args: { paper: ReceiptPaper, rollWidth: RollWidth } },
  (node: HTMLElement, { paper, rollWidth }) =>
    Effect.sync((): PrintPage =>
      paper === "a4"
        ? { _tag: "A4" }
        : { _tag: "Roll", widthMm: rollWidth, heightMm: rollHeightMm(node) },
    ),
);

const PrintReceiptMessage = UiSchema.TaggedEnum({
  CompletedMeasureReceiptSheet: { page: PrintPage, fileStem: Schema.String },
  SucceededDeliverReceipt: { outcome: SavePdfOutcome },
  FailedDeliverReceipt: { message: Schema.String },
  ChangedReceiptInvoice: { found: Schema.Boolean },
});

export const PrintReceiptEvents = UiSchema.TaggedEnum({ Finished: {} });

class DeliverReceipt extends Command.Service<DeliverReceipt>()("receipts/DeliverReceipt", {
  args: { output: ReceiptOutput, page: PrintPage, fileStem: Schema.String },
  success: PrintReceiptMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const shell = yield* ShellClient;
      return ({ output, page, fileStem }) =>
        (output === "pdf" ? shell.ShareSavePdf({ fileStem }) : shell.SharePrint({ page })).pipe(
          Effect.match({
            onSuccess: (outcome) => PrintReceiptMessage.SucceededDeliverReceipt({ outcome }),
            onFailure: () =>
              PrintReceiptMessage.FailedDeliverReceipt({ message: "Could not print the receipt." }),
          }),
        );
    }),
  );
}

const unavailable = Toast.error({
  id: "receipt-unavailable",
  title: "This invoice is no longer available to print.",
});

export const PrintReceiptNoDeps = Html.component({
  name: "PrintReceipt",
  props: Schema.Struct({ invoiceId: InvoiceId, paper: ReceiptPaper, output: ReceiptOutput }),
  model: Schema.Null,
  message: PrintReceiptMessage,
  events: PrintReceiptEvents,
  queries: {
    invoice: {
      query: InvoiceDetail,
      args: ({ props }) => ({ id: props.invoiceId }),
      onChange: (result) =>
        PrintReceiptMessage.ChangedReceiptInvoice({
          found: AsyncResult.isSuccess(result) && result.value !== null,
        }),
    },
  },
  reads: { format: ReceiptFormatProvider, session: SessionProvider },
}).make({
  init: () => null,
  update: ($, message) =>
    PrintReceiptMessage.match(message, {
      CompletedMeasureReceiptSheet: ({ fileStem, page }) =>
        $.run(DeliverReceipt.make({ output: $.props.output, page, fileStem })),
      SucceededDeliverReceipt: ({ outcome }) => {
        const done = $.emit(PrintReceiptEvents.Finished());
        switch (outcome._tag) {
          case "saved":
            return done.send(
              ToastProvider,
              Toast.success({ id: "receipt-saved", title: `Saved ${outcome.fileName}` }),
            );
          case "failed":
            return done.send(
              ToastProvider,
              Toast.error({ id: "receipt-failed", title: outcome.message }),
            );
          case "printed":
          case "cancelled":
            return done;
        }
      },
      FailedDeliverReceipt: ({ message: title }) =>
        $.emit(PrintReceiptEvents.Finished()).send(
          ToastProvider,
          Toast.error({ id: "receipt-failed", title }),
        ),
      ChangedReceiptInvoice: ({ found }) =>
        found ? $.model : $.emit(PrintReceiptEvents.Finished()).send(ToastProvider, unavailable),
    }),
  view: (h) => {
    const invoice = AsyncResult.getOrElse(h.queries.invoice, () => null);
    if (invoice === null) return h.div.class("contents");
    const { format, session } = h.reads;
    const receipt = receiptOf(invoice);
    const storeName = receiptStoreName(
      format,
      session.workspace._tag === "Organization" ? session.workspace.organization.name : null,
    );
    return h.div
      .class("invisible fixed top-0 left-0 print:visible print:static")
      .attr("data-print-root", "")
      .onMount(
        MeasureReceiptSheet({ paper: h.props.paper, rollWidth: format.rollWidth }).pipe(
          Mount.map((page) =>
            PrintReceiptMessage.CompletedMeasureReceiptSheet({
              page,
              fileStem: `invoice-${receipt.number}`,
            }),
          ),
        ),
      )
      .children(ReceiptSheet(h, { format, paper: h.props.paper, receipt, storeName }));
  },
});

export const PrintReceipt = PrintReceiptNoDeps.pipe(
  Component.provide(Layer.mergeAll(InvoiceDetail.layer, DeliverReceipt.layer)),
);
