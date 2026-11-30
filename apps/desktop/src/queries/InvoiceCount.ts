import { Query } from "@effect/ui";
import { entityKey, InvoiceListFilters } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InvoiceCount extends Query.Service<InvoiceCount>()("inventory/InvoiceCount", {
  ...replicaRead,
  args: { filters: InvoiceListFilters },
  success: Schema.Natural,
  tags: replicaTags(entityKey("invoice")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("InvoiceCount", args)).pipe(
            Effect.map(({ count }) => count),
          ),
    ),
  );
}
