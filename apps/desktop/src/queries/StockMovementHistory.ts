import { Query } from "@effect/ui";
import { ProductId, StockMovement } from "@store/contracts";
import { entityKey, HistoryCursor, HistoryLimit } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { historyPayload, HistoryRows } from "@/domain/HistoryPage";
import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class StockMovementHistory extends Query.InfiniteService<StockMovementHistory>()(
  "inventory/StockMovementHistory",
  {
    ...replicaRead,
    args: { productId: ProductId, pageSize: HistoryLimit },
    page: HistoryRows(StockMovement),
    items: (page) => page.rows,
    key: (movement) => movement.id,
    cursor: HistoryCursor,
    next: (page) => Option.fromNullishOr(page.next),
    tags: replicaTags(entityKey("stockMovement")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ productId, pageSize }, cursor) =>
          Effect.flatMap(reads, (client) =>
            client("StockMovementHistory", {
              productId,
              ...historyPayload(pageSize, Option.getOrUndefined(cursor)),
            }),
          ).pipe(Effect.map(({ rows, hasMore, next }) => ({ rows, hasMore, next }))),
    ),
  );
}
