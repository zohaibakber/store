import { Query } from "@effect/ui";
import { PurchaseOrder } from "@store/contracts";
import { entityKey, PurchaseOrderListRequest } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class PurchaseOrderPage extends Query.Service<PurchaseOrderPage>()(
  "inventory/PurchaseOrderPage",
  {
    ...replicaRead,
    args: PurchaseOrderListRequest,
    success: Schema.Array(PurchaseOrder),
    tags: replicaTags(entityKey("purchaseOrder"), entityKey("purchaseOrderItem")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (request) =>
          Effect.flatMap(reads, (client) => client("PurchaseOrderPage", request)).pipe(
            Effect.map(({ orders }) => orders),
          ),
    ),
  );
}
