import { Query } from "@effect/ui";
import { uniqueById } from "@store/client-db";
import { ProductId } from "@store/contracts";
import { PurchaseOrderItemRow, PurchaseOrderRow } from "@store/contracts/entity-rows";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { inChunks, replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class OpenOrderLines extends Query.Service<OpenOrderLines>()("inventory/OpenOrderLines", {
  ...replicaRead,
  args: { productIds: Schema.Array(ProductId) },
  success: Schema.Struct({
    orders: Schema.Array(PurchaseOrderRow),
    lines: Schema.Array(PurchaseOrderItemRow),
  }),
  tags: replicaTags(entityKey("purchaseOrder"), entityKey("purchaseOrderItem")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ productIds }) =>
          inChunks(productIds, (chunk) =>
            Effect.flatMap(reads, (client) => client("OpenOrderLines", { productIds: chunk })),
          ).pipe(
            Effect.map((parts) => ({
              orders: uniqueById(parts.flatMap(({ orders }) => orders)),
              lines: uniqueById(parts.flatMap(({ lines }) => lines)),
            })),
          ),
    ),
  );
}
