import { Query } from "@effect/ui";
import { Product, ProductId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { inChunks, replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductsById extends Query.Service<ProductsById>()("inventory/ProductsById", {
  ...replicaRead,
  args: { ids: Schema.Array(ProductId) },
  success: Schema.Array(Product),
  tags: replicaTags(entityKey("product"), entityKey("category"), entityKey("batch")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ ids }) =>
          inChunks(ids, (chunk) =>
            Effect.flatMap(reads, (client) => client("ProductsById", { ids: chunk })),
          ).pipe(Effect.map((parts) => parts.flatMap(({ products }) => products))),
    ),
  );
}
