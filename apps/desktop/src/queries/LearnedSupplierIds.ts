import { Query } from "@effect/ui";
import { ProductId } from "@store/contracts";
import { entityKey, LearnedSupplier } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { inChunks, replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class LearnedSupplierIds extends Query.Service<LearnedSupplierIds>()(
  "inventory/LearnedSupplierIds",
  {
    ...replicaRead,
    args: { productIds: Schema.Array(ProductId) },
    success: Schema.Array(LearnedSupplier),
    tags: replicaTags(entityKey("purchaseOrder"), entityKey("purchaseOrderItem")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ productIds }) =>
          inChunks(productIds, (chunk) =>
            Effect.flatMap(reads, (client) => client("LearnedSupplierIds", { productIds: chunk })),
          ).pipe(Effect.map((parts) => parts.flatMap(({ suppliers }) => suppliers))),
    ),
  );
}
