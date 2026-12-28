import { PackageIcon } from "@hugeicons/core-free-icons";
import {
  purchaseOrderLineRemaining,
  type PurchaseOrder,
  type PurchaseOrderItem,
  type StockMovement,
} from "@store/contracts";
import { formatPrice } from "@store/services/format";
import type { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { EMPTY, formatCount } from "@/lib/format";
import { formatDateTime } from "@/lib/format-date";
import { formatDelta } from "@/products/stock";
import { byProductName, formatLineQuantity, orderUnits } from "@/purchases/presentation";
import { AppRoute } from "@/routes";
import { Card } from "@/ui/Card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";
import { Kbd } from "@/ui/Kbd";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/Table";

const muted = <M>(h: Html.H<M>) => h.span.class("text-muted-foreground").children(EMPTY);

const endHead = <M>(h: Html.H<M>, width: string, title: string) =>
  TableHead(h).class(`h-8 ${width}`).children(h.span.class("block text-end").children(title));

const endCell = <M>(
  h: Html.H<M>,
  ...content: ReadonlyArray<string | ReturnType<typeof muted<M>>>
) => TableCell(h).children(h.span.class("block text-end tabular-nums").children(...content));

const lineRow = <M>(h: Html.H<M>, item: PurchaseOrderItem) => {
  const remaining = purchaseOrderLineRemaining(item);
  return TableRow(h)
    .key(item.id)
    .children(
      TableCell(h)
        .class("max-w-0")
        .children(
          h.a
            .attr(
              "href",
              AppRoute.print(
                AppRoute.Product({ params: { productId: item.productId }, search: {} }),
              ),
            )
            .attr("title", item.productName)
            .class(
              "block truncate font-medium outline-none hover:underline focus-visible:underline",
            )
            .children(item.productName),
        ),
      endCell(
        h,
        formatLineQuantity(item),
        item.quantityType === "pack"
          ? h.span
              .class("text-muted-foreground")
              .children(` · ${formatCount(item.baseUnitQuantity, "unit")}`)
          : "",
      ),
      endCell(
        h,
        item.receivedBaseUnits === 0 ? muted(h) : formatCount(item.receivedBaseUnits, "unit"),
      ),
      endCell(h, remaining === 0 ? muted(h) : formatCount(remaining, "unit")),
      endCell(h, item.packCost === null ? muted(h) : formatPrice(item.packCost)),
    );
};

export const LinesCard = <M>(h: Html.H<M>, order: PurchaseOrder) => {
  const units = orderUnits(order.items);
  const lines = [...order.items].sort(byProductName);
  return Card(h, {
    description: `${formatCount(order.items.length, "line")} · ${formatCount(units.received, "unit")} of ${formatCount(units.ordered, "unit")} received`,
    flush: true,
    title: "Lines",
    children: [
      order.items.length === 0
        ? Empty(h).children(
            EmptyHeader(h).children(
              EmptyTitle(h).children("No lines on this order"),
              EmptyDescription(h).children("Cancel it and start a new order from Restock."),
            ),
          )
        : Table(h).children(
            TableHeader(h).children(
              TableRow(h).children(
                TableHead(h).class("w-full min-w-48").children("Product"),
                endHead(h, "w-48", "Ordered"),
                endHead(h, "w-32", "Received"),
                endHead(h, "w-32", "Remaining"),
                endHead(h, "w-32", "Pack cost"),
              ),
            ),
            TableBody(h).children(lines.map((item) => lineRow(h, item))),
            TableFooter(h).children(
              TableRow(h).children(
                TableCell(h).attr("colspan", "4").children("Total"),
                TableCell(h)
                  .class("text-end")
                  .children(h.span.class("tabular-nums").children(formatPrice(order.total))),
              ),
            ),
          ),
    ],
  });
};

export const DeliveriesCard = <M>(
  h: Html.H<M>,
  options: {
    readonly deliveries: ReadonlyArray<StockMovement>;
    readonly open: boolean;
    readonly order: PurchaseOrder;
  },
) => {
  const { deliveries, open, order } = options;
  const names = new Map(order.items.map((item) => [item.productId, item.productName]));
  return Card(h, {
    description: deliveries.length === 0 ? undefined : formatCount(deliveries.length, "receipt"),
    flush: true,
    title: "Deliveries",
    children: [
      deliveries.length === 0
        ? Empty(h).children(
            EmptyHeader(h).children(
              EmptyMedia(h).children(Icon(h, PackageIcon)),
              EmptyTitle(h).children("Nothing received yet"),
              EmptyDescription(h).children(
                ...(open
                  ? ["Press ", Kbd(h).children("R"), " when the delivery arrives."]
                  : ["No stock was received against this order."]),
              ),
            ),
          )
        : Table(h)
            .class("table-fixed")
            .children(
              TableHeader(h).children(
                TableRow(h).children(
                  TableHead(h).class("w-48").children("Date"),
                  TableHead(h).children("Product"),
                  endHead(h, "w-40", "Quantity"),
                  TableHead(h).class("w-64").children("Note"),
                ),
              ),
              TableBody(h).children(
                deliveries.map((movement) =>
                  TableRow(h)
                    .key(movement.id)
                    .children(
                      TableCell(h).children(
                        h.span
                          .class("text-muted-foreground tabular-nums")
                          .children(formatDateTime(movement.createdAt)),
                      ),
                      TableCell(h)
                        .class("max-w-0")
                        .children(
                          h.span
                            .class("block truncate")
                            .attr("title", names.get(movement.productId))
                            .children(names.get(movement.productId) ?? muted(h)),
                        ),
                      endCell(h, formatDelta(movement.packDelta, movement.unitDelta)),
                      TableCell(h)
                        .class("max-w-0")
                        .children(
                          h.span
                            .class("block truncate text-muted-foreground")
                            .children(movement.note ?? EMPTY),
                        ),
                    ),
                ),
              ),
            ),
    ],
  });
};
