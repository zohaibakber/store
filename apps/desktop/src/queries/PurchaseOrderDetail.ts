import { Query } from "@effect/ui";
import { PurchaseOrder, PurchaseOrderId, StockMovement } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { detailTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class PurchaseOrderDetail extends Query.Service<PurchaseOrderDetail>()(
  "inventory/PurchaseOrderDetail",
  {
    ...replicaRead,
    args: { id: PurchaseOrderId },
    success: Schema.Struct({
      order: Schema.NullOr(PurchaseOrder),
      deliveries: Schema.Array(StockMovement),
    }),
    tags: detailTags("purchaseOrder"),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("PurchaseOrderDetail", args)).pipe(
            Effect.map(({ order, deliveries }) => ({ order, deliveries })),
          ),
    ),
  );
}
