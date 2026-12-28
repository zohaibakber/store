import { PackageIcon } from "@hugeicons/core-free-icons";
import { formatInvoiceNumber, type InvoiceId, ProductId, StockMovement } from "@store/contracts";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { HISTORY_PAGE_SIZE } from "@/domain/HistoryPage";
import { canonicalIds } from "@/domain/ReplicaRead";
import { EMPTY, formatNumber } from "@/lib/format";
import { formatDate } from "@/lib/format-date";
import { formatDelta } from "@/products/stock";
import { IssuedInvoices } from "@/queries/IssuedInvoices";
import { ProductDetail } from "@/queries/ProductDetail";
import { StockMovementHistory } from "@/queries/StockMovementHistory";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";
import { Skeleton } from "@/ui/Skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";

const MOVEMENT_LABEL = {
  stock_in: "Received",
  sale: "Sold",
  open_pack: "Opened pack",
  adjustment: "Adjusted",
} satisfies Record<StockMovement["type"], string>;

const MOVEMENT_PREVIEW = 10;

const MovementsCardMessage = UiSchema.TaggedEnum({
  ClickedToggleMovements: {},
  ClickedLoadOlderMovements: {},
});

const visibleInvoiceIds = (
  result: AsyncResult.AsyncResult<{ readonly items: ReadonlyArray<StockMovement> }, unknown>,
  expanded: boolean,
): ReadonlyArray<InvoiceId> => {
  if (!AsyncResult.isSuccess(result)) return [];
  const shown = expanded ? result.value.items : result.value.items.slice(0, MOVEMENT_PREVIEW);
  return canonicalIds(
    shown.flatMap((movement) => (movement.invoiceId === null ? [] : [movement.invoiceId])),
  );
};

export const MovementsCard = Html.component({
  name: "MovementsCard",
  props: Schema.Struct({ productId: ProductId }),
  model: Schema.Struct({ expanded: Schema.Boolean }),
  message: MovementsCardMessage,
  queries: {
    product: { query: ProductDetail, args: ({ props }) => ({ id: props.productId }) },
    movements: {
      query: StockMovementHistory,
      args: ({ props }) => ({ productId: props.productId, pageSize: HISTORY_PAGE_SIZE }),
    },
    invoices: {
      query: IssuedInvoices,
      args: ({ model, queries }) => {
        const ids = visibleInvoiceIds(queries.movements, model.expanded);
        return ids.length === 0 ? undefined : { ids };
      },
    },
  },
}).make({
  init: () => ({ expanded: false }),
  update: {
    ClickedToggleMovements: ($) => $.evolve({ expanded: (expanded) => !expanded }),
    ClickedLoadOlderMovements: ($) => $.loadMore("movements"),
  },
  view: (h, model) => {
    if (!AsyncResult.isSuccess(h.queries.product) || h.queries.product.value === null)
      return h.span.class("hidden");
    const product = h.queries.product.value;
    const result = h.queries.movements;
    const movementsReady = AsyncResult.isSuccess(result);
    const movements = movementsReady ? result.value.items : [];
    const hasMore = movementsReady && result.value.more._tag !== "End";
    const loadingMore = movementsReady && result.value.more._tag === "Loading";
    const batchNumbers = new Map(product.batches.map((batch) => [batch.id, batch.batchNumber]));
    const invoiceNumbers = new Map(
      (AsyncResult.isSuccess(h.queries.invoices) ? h.queries.invoices.value : []).map((invoice) => [
        invoice.id,
        invoice.invoiceNumber,
      ]),
    );
    const shown = model.expanded ? movements : movements.slice(0, MOVEMENT_PREVIEW);
    const muted = () => h.span.class("text-muted-foreground").children(EMPTY);

    const reference = (movement: StockMovement) => {
      if (movement.invoiceId !== null) {
        const invoiceNumber = invoiceNumbers.get(movement.invoiceId);
        return h.a
          .attr(
            "href",
            AppRoute.print(AppRoute.Invoice({ params: { invoiceId: movement.invoiceId } })),
          )
          .class("tabular-nums hover:underline")
          .children(
            invoiceNumber === undefined
              ? "Invoice"
              : `Invoice #${formatInvoiceNumber(invoiceNumber)}`,
          );
      }
      const batchNumber = batchNumbers.get(movement.batchId);
      const text = movement.note || (batchNumber ? `Batch ${batchNumber}` : null);
      return text
        ? h.span.attr("title", text).class("block max-w-56 truncate").children(text)
        : muted();
    };

    const showTable = !movementsReady || movements.length > 0;
    return Card(h, {
      title: "Recent movements",
      flush: showTable,
      action:
        movements.length > MOVEMENT_PREVIEW || hasMore
          ? [
              Button(h, { size: "sm", variant: "ghost" })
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
      children: !showTable
        ? [
            Empty(h).children(
              EmptyHeader(h).children(
                EmptyMedia(h).children(Icon(h, PackageIcon)),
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
                !movementsReady
                  ? Array.from({ length: 5 }, (_, index) =>
                      TableRow(h)
                        .key(`skeleton-${index}`)
                        .attr("aria-hidden", "true")
                        .children(
                          TableCell(h).children(Skeleton(h).class("h-4 w-20")),
                          TableCell(h).children(Skeleton(h).class("h-4 w-14")),
                          TableCell(h).children(
                            h.div.class("flex justify-end").children(Skeleton(h).class("h-4 w-12")),
                          ),
                          TableCell(h).children(Skeleton(h).class("h-4 w-24")),
                        ),
                    )
                  : shown.map((movement) => {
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
                  Button(h, { size: "sm", variant: "ghost", loading: loadingMore })
                    .on("click", MovementsCardMessage.ClickedLoadOlderMovements())
                    .children("Load older movements"),
                ),
          ],
    });
  },
});
