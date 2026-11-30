import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { formatInvoiceNumber, InvoiceId, Product, StockMovement } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { FrameCard } from "@/components/FrameCard";
import { formatDelta } from "@/components/products/stock";
import { HISTORY_PAGE_SIZE } from "@/domain/HistoryPage";
import { EMPTY, formatNumber } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { StockMovementHistory } from "@/queries/StockMovementHistory";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/ui/Empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";

const MOVEMENT_LABEL = {
  stock_in: "Received",
  sale: "Sold",
  open_pack: "Opened pack",
  adjustment: "Adjusted",
} satisfies Record<StockMovement["type"], string>;

const MOVEMENT_PREVIEW = 10;

const MovementInvoiceLinkNoDeps = Html.component({
  name: "MovementInvoiceLink",
  props: Schema.Struct({ invoiceId: InvoiceId }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { invoice: { query: InvoiceDetail, args: ({ props }) => ({ id: props.invoiceId }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const invoice = AsyncResult.isSuccess(h.queries.invoice) ? h.queries.invoice.value : null;
    return h.a
      .attr("href", AppRoute.print(AppRoute.Invoice({ params: { invoiceId: h.props.invoiceId } })))
      .class("hover:underline")
      .children(
        invoice === null ? "Invoice" : `Invoice #${formatInvoiceNumber(invoice.invoiceNumber)}`,
      );
  },
});

const MovementInvoiceLink = MovementInvoiceLinkNoDeps.pipe(Component.provide(InvoiceDetail.layer));

const MovementsCardMessage = UiSchema.TaggedEnum({
  ClickedToggleMovements: {},
  ClickedLoadOlderMovements: {},
});

export const MovementsCardNoDeps = Html.component({
  name: "MovementsCard",
  props: Schema.Struct({ product: Product }),
  model: Schema.Struct({ expanded: Schema.Boolean }),
  message: MovementsCardMessage,
  queries: {
    movements: {
      query: StockMovementHistory,
      args: ({ props }) => ({ productId: props.product.id, pageSize: HISTORY_PAGE_SIZE }),
    },
  },
}).make({
  init: () => ({ expanded: false }),
  update: ($, message) =>
    MovementsCardMessage.match(message, {
      ClickedToggleMovements: () => $.evolve({ expanded: (expanded) => !expanded }),
      ClickedLoadOlderMovements: () => $.loadMore("movements"),
    }),
  view: (h, model) => {
    const { product } = h.props;
    const result = h.queries.movements;
    const movements = AsyncResult.isSuccess(result) ? result.value.items : [];
    const hasMore = AsyncResult.isSuccess(result) && result.value.more._tag !== "End";
    const loadingMore = AsyncResult.isSuccess(result) && result.value.more._tag === "Loading";
    const batchNumbers = new Map(product.batches.map((batch) => [batch.id, batch.batchNumber]));
    const shown = model.expanded ? movements : movements.slice(0, MOVEMENT_PREVIEW);
    const muted = () => h.span.class("text-muted-foreground").children(EMPTY);

    const reference = (movement: StockMovement) => {
      if (movement.invoiceId !== null) {
        return MovementInvoiceLink(h, {
          key: movement.id,
          props: { invoiceId: movement.invoiceId },
        });
      }
      const batchNumber = batchNumbers.get(movement.batchId);
      const text = movement.note || (batchNumber ? `Batch ${batchNumber}` : null);
      return text
        ? h.span.attr("title", text).class("block max-w-56 truncate leading-tight").children(text)
        : muted();
    };

    return FrameCard(h, {
      title: "Recent movements",
      table: movements.length > 0,
      action:
        movements.length > MOVEMENT_PREVIEW || hasMore
          ? [
              Button(h, { size: "xs", variant: "ghost" })
                .on("click", MovementsCardMessage.ClickedToggleMovements())
                .children(
                  model.expanded
                    ? "Show less"
                    : hasMore
                      ? "Show more"
                      : `Show all ${formatNumber(movements.length)}`,
                ),
            ]
          : undefined,
      children:
        movements.length === 0
          ? [
              Empty(h).children(
                EmptyHeader(h).children(
                  EmptyTitle(h).children("No movements yet"),
                  EmptyDescription(h).children("Receipts and sales show up here."),
                ),
              ),
            ]
          : [
              Table(h).children(
                TableHeader(h).children(
                  TableRow(h).children(
                    TableHead(h).children("Date"),
                    TableHead(h).children("Type"),
                    TableHead(h).children(h.div.class("text-end").children("Quantity")),
                    TableHead(h).children("Reference"),
                  ),
                ),
                TableBody(h).children(
                  shown.map((movement) => {
                    const net = movement.packDelta * product.unitsPerPack + movement.unitDelta;
                    return TableRow(h)
                      .key(movement.id)
                      .children(
                        TableCell(h).children(
                          h.span
                            .class("text-muted-foreground tabular-nums")
                            .children(formatDate(movement.createdAt)),
                        ),
                        TableCell(h).children(MOVEMENT_LABEL[movement.type]),
                        TableCell(h).children(
                          h.div
                            .class(
                              "text-end tabular-nums",
                              net > 0 && "text-success-foreground",
                              net === 0 && "text-muted-foreground",
                            )
                            .children(formatDelta(movement.packDelta, movement.unitDelta)),
                        ),
                        TableCell(h).children(reference(movement)),
                      );
                  }),
                ),
              ),
              model.expanded &&
                hasMore &&
                h.div
                  .class("flex justify-center border-t p-2")
                  .children(
                    Button(h, { size: "xs", variant: "ghost", loading: loadingMore })
                      .on("click", MovementsCardMessage.ClickedLoadOlderMovements())
                      .children("Load older movements"),
                  ),
            ],
    });
  },
});

export const MovementsCard = MovementsCardNoDeps.pipe(
  Component.provide(StockMovementHistory.layer),
);
