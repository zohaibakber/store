import { Query } from "@effect/ui";
import { ProductRow } from "@store/contracts/entity-rows";
import { entityKey, MAX_SEARCH_QUERIES, SearchLimit, SearchQuery } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class SearchProducts extends Query.Service<SearchProducts>()("inventory/SearchProducts", {
  ...replicaRead,
  args: {
    queries: Schema.Array(SearchQuery).check(Schema.isMaxLength(MAX_SEARCH_QUERIES)),
    limit: SearchLimit,
  },
  success: Schema.Array(ProductRow),
  tags: replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("SearchProducts", args)).pipe(
            Effect.map(({ products }) => products),
          ),
    ),
  );
}
