import { BatchRow, CategoryRow, ProductRow } from "@store/contracts/entity-rows";
import { entityKey, SearchLimit, SearchQuery } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { ephemeralReplicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class SearchProductStock extends Query.Service<SearchProductStock>()(
  "inventory/SearchProductStock",
  {
    ...ephemeralReplicaRead,
    args: { query: SearchQuery, limit: SearchLimit },
    success: Schema.Struct({
      products: Schema.Array(ProductRow),
      categories: Schema.Array(CategoryRow),
      batches: Schema.Array(BatchRow),
    }),
    tags: replicaTags(entityKey("product"), entityKey("category"), entityKey("batch")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("SearchProductStock", args)).pipe(
            Effect.map(({ products, categories, batches }) => ({ products, categories, batches })),
          ),
    ),
  );
}
