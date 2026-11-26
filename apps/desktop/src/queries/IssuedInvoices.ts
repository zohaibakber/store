import { Query } from "@effect/ui";
import { InvoiceId } from "@store/contracts";
import { entityKey, IssuedInvoice } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { inChunks, replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class IssuedInvoices extends Query.Service<IssuedInvoices>()("inventory/IssuedInvoices", {
  ...replicaRead,
  args: { ids: Schema.Array(InvoiceId) },
  success: Schema.Array(IssuedInvoice),
  tags: replicaTags(entityKey("invoice")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        ({ ids }) =>
          inChunks(ids, (chunk) =>
            Effect.flatMap(reads, (client) => client("IssuedInvoices", { ids: chunk })),
          ).pipe(Effect.map((parts) => parts.flatMap(({ invoices }) => invoices))),
    ),
  );
}
