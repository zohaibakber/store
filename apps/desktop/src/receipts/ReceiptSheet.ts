import * as Str from "effect/String";
import type { Html } from "effect/ui/html";

import { formatDateTime } from "@/lib/format-date";
import type { ReceiptFormat, ReceiptPaper } from "@/lib/receipt-format";
import type { Receipt } from "@/receipts/receipt";

const WALK_IN = "Walk-in customer";

const Block = <M>(h: Html.H<M>, text: string, className?: string) =>
  !Str.hasNonWhitespace(text)
    ? null
    : h.p.class("wrap-anywhere whitespace-pre-line", className).children(text.trim());

const AmountRow = <M>(h: Html.H<M>, label: string, value: string, strong = false) =>
  h.div
    .class("flex items-baseline justify-between gap-4", strong && "font-medium")
    .children(h.dt.children(label), h.dd.class("tabular-nums").children(value));

const Amounts = <M>(h: Html.H<M>, receipt: Receipt) =>
  receipt.discount === null
    ? null
    : [
        AmountRow(h, "Subtotal", receipt.subtotal).key("subtotal"),
        AmountRow(h, "Discount", `−${receipt.discount}`).key("discount"),
      ];

interface LayoutOptions {
  readonly format: ReceiptFormat;
  readonly receipt: Receipt;
  readonly storeName: string | null;
}

const A4Invoice = <M>(h: Html.H<M>, { format, receipt, storeName }: LayoutOptions) =>
  h.article.class("flex flex-col gap-6 text-sm").children(
    h.header
      .class("flex items-start justify-between gap-8")
      .children(
        h.div
          .class("flex min-w-0 flex-col gap-0.5 text-muted-foreground")
          .children(
            storeName !== null &&
              h.p.class("text-lg font-medium wrap-anywhere text-foreground").children(storeName),
            Block(h, format.address),
            Block(h, format.phone, "tabular-nums"),
            Block(h, format.registration),
          ),
        h.div
          .class("flex shrink-0 flex-col gap-0.5 text-end tabular-nums")
          .children(
            h.p.class("text-lg font-medium").children(`Invoice #${receipt.number}`),
            h.p.class("text-muted-foreground").children(formatDateTime(receipt.issuedAt)),
          ),
      ),
    h.p.children(
      h.span.class("text-muted-foreground").children("Customer "),
      h.span.class("font-medium wrap-anywhere").children(receipt.customer ?? WALK_IN),
    ),
    h.table.class("w-full border-collapse").children(
      h.thead.children(
        h.tr
          .class("border-b text-muted-foreground")
          .children(
            h.th.class("w-8 py-1.5 text-start font-medium").children("#"),
            h.th.class("py-1.5 text-start font-medium").children("Product"),
            format.showBatch && h.th.class("w-28 py-1.5 text-start font-medium").children("Batch"),
            h.th.class("w-24 py-1.5 text-end font-medium").children("Qty"),
            h.th.class("w-28 py-1.5 text-end font-medium").children("Unit price"),
            h.th.class("w-28 py-1.5 text-end font-medium").children("Amount"),
          ),
      ),
      h.tbody.children(
        receipt.lines.map((line, index) =>
          h.tr
            .key(line.key)
            .class("break-inside-avoid border-b align-top")
            .children(
              h.td.class("py-1.5 tabular-nums").children(String(index + 1)),
              h.td.class("py-1.5 pe-4 wrap-anywhere").children(line.name),
              format.showBatch &&
                h.td.class("py-1.5 pe-4 wrap-anywhere tabular-nums").children(line.batch ?? ""),
              h.td.class("py-1.5 text-end tabular-nums").children(line.quantity),
              h.td.class("py-1.5 text-end tabular-nums").children(line.unitPrice),
              h.td.class("py-1.5 text-end tabular-nums").children(line.amount),
            ),
        ),
      ),
    ),
    h
      .el("dl")
      .attr("class", "flex w-64 break-inside-avoid flex-col gap-1 self-end")
      .children(
        Amounts(h, receipt),
        h.div.class("text-base").children(AmountRow(h, "Total", receipt.total, true)),
      ),
    Block(h, format.footer, "text-muted-foreground"),
  );

const Rule = <M>(h: Html.H<M>) =>
  h.div.attr("aria-hidden", "true").class("border-t border-dashed border-foreground");

const ThermalReceipt = <M>(h: Html.H<M>, { format, receipt, storeName }: LayoutOptions) =>
  h.article.class("flex flex-col gap-2 text-xs").children(
    h.header
      .class("flex flex-col items-center gap-0.5 text-center")
      .children(
        storeName !== null && h.p.class("text-base font-medium wrap-anywhere").children(storeName),
        Block(h, format.address),
        Block(h, format.phone, "tabular-nums"),
        Block(h, format.registration),
      ),
    Rule(h),
    h.div
      .class("flex flex-wrap justify-between gap-x-2 tabular-nums")
      .children(
        h.span.class("font-medium").children(`Invoice #${receipt.number}`),
        h.span.children(formatDateTime(receipt.issuedAt)),
      ),
    receipt.customer !== null &&
      h.p.class("wrap-anywhere").children(`Customer: ${receipt.customer}`),
    Rule(h),
    h.ul.class("flex flex-col gap-1.5").children(
      receipt.lines.map((line) =>
        h.li
          .key(line.key)
          .class("break-inside-avoid")
          .children(
            h.p.class("wrap-anywhere").children(line.name),
            h.div
              .class("flex flex-wrap justify-between gap-x-2 tabular-nums")
              .children(
                h.span.children(`${line.quantity} × ${line.unitPrice}`),
                h.span.class("ms-auto").children(line.amount),
              ),
            format.showBatch &&
              line.batch !== null &&
              h.p.class("wrap-anywhere tabular-nums").children(`Batch ${line.batch}`),
          ),
      ),
    ),
    Rule(h),
    h
      .el("dl")
      .attr("class", "flex flex-col gap-0.5")
      .children(
        Amounts(h, receipt),
        h.div.class("text-sm").children(AmountRow(h, "Total", receipt.total, true)),
      ),
    Str.hasNonWhitespace(format.footer) && [Rule(h), Block(h, format.footer, "text-center")],
  );

export const sheetOf = (paper: ReceiptPaper, format: Pick<ReceiptFormat, "rollWidth">) =>
  paper === "a4" ? "a4" : (`roll-${format.rollWidth}` as const);

export const ReceiptSheet = <M>(
  h: Html.H<M>,
  options: LayoutOptions & { readonly paper: ReceiptPaper },
) =>
  h.div
    .class("bg-background text-foreground")
    .attr("data-paper", sheetOf(options.paper, options.format))
    .children(options.paper === "a4" ? A4Invoice(h, options) : ThermalReceipt(h, options));
