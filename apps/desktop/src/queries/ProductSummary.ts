import { Query } from "@effect/ui";
import {
  entityKey,
  PRODUCT_FACET_COLUMNS,
  ProductFacet,
  ProductListFilters,
} from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductSummary extends Query.Service<ProductSummary>()("inventory/ProductSummary", {
  ...replicaRead,
  args: {
    filters: ProductListFilters,
    distinct: Schema.Array(Schema.Literals(PRODUCT_FACET_COLUMNS)),
  },
  success: Schema.Struct({ count: Schema.Natural, distinct: Schema.Array(ProductFacet) }),
  tags: replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("ProductSummary", args)).pipe(
            Effect.map(({ count, distinct }) => ({ count, distinct })),
          ),
    ),
  );
}
