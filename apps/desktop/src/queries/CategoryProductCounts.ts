import { CategoryProductCount, entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class CategoryProductCounts extends Query.Service<CategoryProductCounts>()(
  "inventory/CategoryProductCounts",
  {
    ...replicaRead,
    success: Schema.Array(CategoryProductCount),
    tags: replicaTags(entityKey("product"), entityKey("category")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        () =>
          Effect.flatMap(reads, (client) => client("CategoryProductCounts", undefined)).pipe(
            Effect.map(({ counts }) => counts),
          ),
    ),
  );
}
