import { Query } from "@effect/ui";
import { Invoice, InvoiceId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { replicaRead } from "@/domain/ReplicaRead";
import { detailTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InvoiceDetail extends Query.Service<InvoiceDetail>()("inventory/InvoiceDetail", {
  ...replicaRead,
  args: { id: InvoiceId },
  success: Schema.NullOr(Invoice),
  tags: detailTags("invoice"),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ reads }) =>
        (args) =>
          Effect.flatMap(reads, (client) => client("InvoiceById", args)).pipe(
            Effect.map(({ invoice }) => invoice),
          ),
    ),
  );
}
