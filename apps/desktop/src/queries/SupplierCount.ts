import { Query } from "@effect/ui";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class SupplierCount extends Query.Service<SupplierCount>()("inventory/SupplierCount", {
  ...replicaRead,
  args: {},
  success: Schema.Natural,
  tags: replicaTags(entityKey("supplier")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        () =>
          Effect.flatMap(reads, (client) => client("SupplierCount", undefined)).pipe(
            Effect.map(({ count }) => count),
          ),
    ),
  );
}
