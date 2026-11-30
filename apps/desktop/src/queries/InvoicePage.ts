import { Query } from "@effect/ui";
import { Invoice } from "@store/contracts";
import { entityKey, InvoiceListRequest } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InvoicePage extends Query.Service<InvoicePage>()("inventory/InvoicePage", {
  ...replicaRead,
  args: InvoiceListRequest,
  success: Schema.Array(Invoice),
  tags: replicaTags(entityKey("invoice"), entityKey("invoiceItem")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (request) =>
          Effect.flatMap(reads, (client) => client("InvoicePage", request)).pipe(
            Effect.map(({ invoices }) => invoices),
          ),
    ),
  );
}
