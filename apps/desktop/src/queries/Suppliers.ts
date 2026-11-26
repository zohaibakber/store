import { Query } from "@effect/ui";
import { Supplier } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { byLocaleName } from "@/inventory/sorting";

export class Suppliers extends Query.Service<Suppliers>()("inventory/Suppliers", {
  ...replicaRead,
  args: {},
  success: Schema.Array(Supplier),
  tags: replicaTags(entityKey("supplier")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        () =>
          Effect.flatMap(reads, (client) => client("Suppliers", undefined)).pipe(
            Effect.map(({ suppliers }) => byLocaleName(suppliers)),
          ),
    ),
  );
}
