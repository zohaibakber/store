import { Invoice01Icon } from "@hugeicons/core-free-icons";
import { formatInvoiceNumber } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { FrameCard } from "@/components/FrameCard";
import { RECENT_INVOICE_LIMIT } from "@/insights/presentation";
import { EmptyState, End, ViewAll } from "@/insights/SectionParts";
import { formatRelativeTime } from "@/lib/format";
import { InvoiceHistory } from "@/queries/InvoiceHistory";
import { AppRoute } from "@/routes";
import { ClockProvider } from "@/shell/ClockProvider";
import { Skeleton } from "@/ui/Skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";

export const RecentInvoicesNoDeps = Html.component({
  name: "RecentInvoices",
  model: Schema.Null,
  message: Schema.Never,
  reads: { clock: ClockProvider },
  queries: {
    invoices: { query: InvoiceHistory, args: () => ({ pageSize: RECENT_INVOICE_LIMIT }) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const initial = !AsyncResult.isSuccess(h.queries.invoices);
    const invoices = AsyncResult.isSuccess(h.queries.invoices)
      ? h.queries.invoices.value.items.slice(0, RECENT_INVOICE_LIMIT)
      : [];
    const showTable = initial || invoices.length > 0;
    return FrameCard(h, {
      title: "Recent invoices",
      action: [ViewAll(h, { href: AppRoute.print(AppRoute.Invoices()), label: "View all" })],
      flush: !showTable,
      table: showTable,
      children: [
        !showTable
          ? EmptyState(h, {
              description: "Completed sales show up here.",
              icon: Invoice01Icon,
              title: "No invoices yet",
            })
          : Table(h)
              .attr("aria-label", "Recent invoices")
              .attr("aria-busy", initial ? "true" : undefined)
              .children(
                TableHeader(h).children(
                  TableRow(h).children(
                    TableHead(h).class("h-8").children("Invoice"),
                    TableHead(h).class("h-8").children("Customer"),
                    TableHead(h)
                      .class("h-8")
                      .children(End(h, ["When"])),
                    TableHead(h)
                      .class("h-8")
                      .children(End(h, ["Total"])),
                  ),
                ),
                TableBody(h).children(
                  initial
                    ? Array.from({ length: RECENT_INVOICE_LIMIT }, (_, index) =>
                        TableRow(h)
                          .key(`skeleton-${index}`)
                          .children(
                            TableCell(h).children(Skeleton(h).class("h-4 w-16")),
                            TableCell(h).class("w-full").children(Skeleton(h).class("h-4 w-32")),
                            TableCell(h).children(Skeleton(h).class("ms-auto h-4 w-14")),
                            TableCell(h).children(Skeleton(h).class("ms-auto h-4 w-16")),
                          ),
                      )
                    : invoices.map((invoice) =>
                        TableRow(h)
                          .key(invoice.id)
                          .children(
                            TableCell(h).children(
                              h.a
                                .attr(
                                  "href",
                                  AppRoute.print(
                                    AppRoute.Invoice({ params: { invoiceId: invoice.id } }),
                                  ),
                                )
                                .class(
                                  "font-medium tabular-nums outline-none before:absolute before:inset-0 focus-visible:underline",
                                )
                                .children(`#${formatInvoiceNumber(invoice.invoiceNumber)}`),
                            ),
                            TableCell(h)
                              .class("w-full")
                              .children(
                                h.div
                                  .class(
                                    "w-0 min-w-full truncate leading-tight",
                                    !invoice.customerName && "text-muted-foreground",
                                  )
                                  .children(invoice.customerName ?? "Walk-in customer"),
                              ),
                            TableCell(h).children(
                              h.div
                                .class("text-right text-muted-foreground tabular-nums")
                                .children(formatRelativeTime(invoice.createdAt, h.reads.clock.now)),
                            ),
                            TableCell(h).children(End(h, [formatPrice(invoice.total)])),
                          ),
                      ),
                ),
              ),
      ],
    });
  },
});

export const RecentInvoices = RecentInvoicesNoDeps.pipe(Component.provide(InvoiceHistory.layer));
