import { Query } from "@effect/ui";
import { Product, ProductId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { detailTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductDetail extends Query.Service<ProductDetail>()("inventory/ProductDetail", {
  ...replicaRead,
  args: { id: ProductId },
  success: Schema.NullOr(Product),
  tags: detailTags("product"),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ id }) =>
          Effect.flatMap(reads, (client) => client("ProductsById", { ids: [id] })).pipe(
            Effect.map(({ products }) => products[0] ?? null),
          ),
    ),
  );
}
