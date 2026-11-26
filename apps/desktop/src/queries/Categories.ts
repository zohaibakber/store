import { Query } from "@effect/ui";
import { Category } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { byLocaleName } from "@/inventory/sorting";

export class Categories extends Query.Service<Categories>()("inventory/Categories", {
  ...replicaRead,
  args: {},
  success: Schema.Array(Category),
  tags: replicaTags(entityKey("category")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        () =>
          Effect.flatMap(reads, (client) => client("Categories", undefined)).pipe(
            Effect.map(({ categories }) => byLocaleName(categories)),
          ),
    ),
  );
}
