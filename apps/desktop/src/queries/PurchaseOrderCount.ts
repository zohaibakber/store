import { Query } from "@effect/ui";
import { entityKey, PurchaseOrderListFilters } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class PurchaseOrderCount extends Query.Service<PurchaseOrderCount>()(
  "inventory/PurchaseOrderCount",
  {
    ...replicaRead,
    args: { filters: PurchaseOrderListFilters },
    success: Schema.Natural,
    tags: replicaTags(entityKey("purchaseOrder")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("PurchaseOrderCount", args)).pipe(
            Effect.map(({ count }) => count),
          ),
    ),
  );
}
