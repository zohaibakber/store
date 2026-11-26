import { Query } from "@effect/ui";
import { Invoice } from "@store/contracts";
import { entityKey, HistoryCursor, HistoryLimit } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { historyPayload, HistoryRows } from "@/domain/HistoryPage";
import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InvoiceHistory extends Query.InfiniteService<InvoiceHistory>()(
  "inventory/InvoiceHistory",
  {
    ...replicaRead,
    args: { pageSize: HistoryLimit },
    page: HistoryRows(Invoice),
    items: (page) => page.rows,
    key: (invoice) => invoice.id,
    cursor: HistoryCursor,
    next: (page) => Option.fromNullishOr(page.next),
    tags: replicaTags(entityKey("invoice"), entityKey("invoiceItem")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ pageSize }, cursor) =>
          Effect.flatMap(reads, (client) =>
            client("InvoiceHistory", historyPayload(pageSize, Option.getOrUndefined(cursor))),
          ).pipe(Effect.map(({ rows, hasMore, next }) => ({ rows, hasMore, next }))),
    ),
  );
}
