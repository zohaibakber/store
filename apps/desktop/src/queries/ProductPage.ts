import { Query } from "@effect/ui";
import { ProductRow } from "@store/contracts/entity-rows";
import { entityKey, ProductListRequest } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductPage extends Query.Service<ProductPage>()("inventory/ProductPage", {
  ...replicaRead,
  args: ProductListRequest,
  success: Schema.Array(ProductRow),
  tags: replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (request) =>
          Effect.flatMap(reads, (client) => client("ProductPage", request)).pipe(
            Effect.map(({ products }) => products),
          ),
    ),
  );
}
