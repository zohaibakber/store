import { Component, Head } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { formatInvoiceNumber, type Invoice, type InvoiceItem } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import { format } from "date-fns";
import * as Cause from "effect/Cause";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { DetailLoadError } from "@/components/DetailLoadError";
import { DetailNotFound } from "@/components/DetailNotFound";
import { FrameCard } from "@/components/FrameCard";
import { PageLoading } from "@/components/Loading";
import {
  PageAction,
  PageDescription,
  PageHeader,
  PageHeading,
  PageLayout,
} from "@/components/PageLayout";
import { titleOf } from "@/domain/RouteMeta";
import { BackToInvoicesLink, NewSaleLink } from "@/invoices/NewSaleLink";
import { EMPTY, formatCount } from "@/lib/format";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { InvoiceStaff } from "@/queries/InvoiceStaff";
import { PrintReceiptAction } from "@/receipts/PrintReceiptAction";
import { AppRoute } from "@/routes";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/Table";

const itemTotal = (item: InvoiceItem) => item.quantity * item.salePrice;

const AmountCell = <M>(h: Html.H<M>, text: string, strong = false) =>
  TableCell(h).children(
    h.span.class("block text-end tabular-nums", strong && "font-medium").children(text),
  );

const HeadCell = <M>(h: Html.H<M>, label: string, className: string, end = false) =>
  TableHead(h)
    .class("h-8", className)
    .children(end ? h.span.class("block text-end").children(label) : label);

const staffLine = (
  staff: AsyncResult.AsyncResult<{ soldBy: string | null; startedBy: string | null }, unknown>,
) =>
  Option.match(AsyncResult.value(staff), {
    onNone: () => "",
    onSome: ({ soldBy, startedBy }) =>
      soldBy === null
        ? ""
        : ` · Sold by ${soldBy}${startedBy === null ? "" : ` · Started by ${startedBy}`}`,
  });

const ItemsTable = <M>(h: Html.H<M>, invoice: Invoice) => {
  const subtotal = invoice.items.reduce((sum, item) => sum + itemTotal(item), 0);
  const discount = subtotal - invoice.total;
  return Table(h).children(
    TableHeader(h).children(
      TableRow(h).children(
        HeadCell(h, "Product", "w-full min-w-48"),
        HeadCell(h, "Batch", ""),
        HeadCell(h, "Qty", "w-28", true),
        HeadCell(h, "Unit price", "w-32", true),
        HeadCell(h, "Total", "w-32", true),
      ),
    ),
    TableBody(h).children(
      invoice.items.map((item) =>
        TableRow(h)
          .key(item.id)
          .children(
            TableCell(h)
              .class("max-w-0")
              .children(
                h.span
                  .class("block truncate leading-tight font-medium")
                  .attr("title", item.productName)
                  .children(item.productName),
              ),
            TableCell(h).children(
              h.span
                .class("block max-w-48 truncate text-muted-foreground tabular-nums")
                .attr("title", item.batchNumber ?? undefined)
                .children(item.batchNumber ?? EMPTY),
            ),
            AmountCell(
              h,
              formatCount(item.quantity, item.quantityType === "pack" ? "pack" : "unit"),
            ),
            AmountCell(h, formatPrice(item.salePrice)),
            AmountCell(h, formatPrice(itemTotal(item)), true),
          ),
      ),
    ),
    TableFooter(h).children(
      discount > 0 && [
        TableRow(h)
          .key("subtotal")
          .children(
            TableCell(h).attr("colspan", "4").children("Subtotal"),
            AmountCell(h, formatPrice(subtotal)),
          ),
        TableRow(h)
          .key("discount")
          .children(
            TableCell(h).attr("colspan", "4").children("Discount"),
            AmountCell(h, `−${formatPrice(discount)}`),
          ),
      ],
      TableRow(h)
        .key("total")
        .children(
          TableCell(h).attr("colspan", "4").children("Total"),
          TableCell(h)
            .class("text-end")
            .children(h.span.class("tabular-nums").children(formatPrice(invoice.total))),
        ),
    ),
  );
};

const InvoiceDetailView = <M>(
  h: Html.H<M>,
  invoice: Invoice,
  staff: Parameters<typeof staffLine>[0],
) => {
  const units = invoice.items.reduce((sum, item) => sum + item.baseUnitQuantity, 0);
  return PageLayout(h, { width: "narrow" }).children(
    PageHeader(h).children(
      PageHeading(h).children(
        "Invoice ",
        h.span.class("tabular-nums").children(`#${formatInvoiceNumber(invoice.invoiceNumber)}`),
      ),
      PageDescription(h).children(
        `${invoice.customerName ?? "Walk-in customer"} · ${format(invoice.createdAt, "d MMM yyyy")} · ${format(invoice.createdAt, "h:mm a")}`,
        h.span.attr("data-testid", "invoice-staff").children(staffLine(staff)),
      ),
      PageAction(h).children(
        PrintReceiptAction(h, { props: { invoiceId: invoice.id } }),
        NewSaleLink(h),
      ),
    ),
    FrameCard(h, {
      description: `${formatCount(invoice.items.length, "line")} · ${formatCount(units, "unit")}`,
      table: true,
      title: "Items",
      children: [ItemsTable(h, invoice)],
    }),
  );
};

export const InvoicePageNoDeps = Html.component({
  name: "InvoicePage",
  props: Schema.Struct({ route: AppRoute.subset(["Invoice"]) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    invoice: { query: InvoiceDetail, args: ({ props }) => ({ id: props.route.params.invoiceId }) },
    staff: { query: InvoiceStaff, args: ({ props }) => ({ id: props.route.params.invoiceId }) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h) =>
    AsyncResult.match(h.queries.invoice, {
      onInitial: () => PageLoading(h),
      onFailure: ({ cause }) =>
        DetailLoadError(h, {
          error: Cause.squash(cause),
          subject: "invoice",
          children: [BackToInvoicesLink(h)],
        }),
      onSuccess: ({ value }) =>
        value === null
          ? DetailNotFound(h, { title: "Invoice not found", children: [BackToInvoicesLink(h)] })
          : InvoiceDetailView(h, value, h.queries.staff),
    }),
});

export const InvoicePage = InvoicePageNoDeps.pipe(
  Component.provide(InvoiceDetail.layer.pipe(Layer.merge(InvoiceStaff.layer))),
);
