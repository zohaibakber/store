import { Query } from "@effect/ui";
import { InvoiceId, InvoiceStaff as InvoiceStaffRecord } from "@store/contracts";
import * as Effect from "effect/Effect";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InvoiceStaff extends Query.Service<InvoiceStaff>()("inventory/InvoiceStaff", {
  ...replicaRead,
  args: { id: InvoiceId },
  success: InvoiceStaffRecord,
  tags: replicaTags(),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("InvoiceStaff", args)).pipe(
            Effect.map(({ staff }) => staff),
          ),
    ),
  );
}
