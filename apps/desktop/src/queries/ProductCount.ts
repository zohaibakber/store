import { Query } from "@effect/ui";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ReadError } from "@/domain/ReadError";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductCount extends Query.Service<ProductCount>()("inventory/ProductCount", {
  args: {},
  success: Schema.Number,
  error: ReadError,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
  tags: replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const workspace = yield* InventoryWorkspace;
      return () =>
        workspace.reads.pipe(
          Effect.flatMap((reads) => reads("ProductSummary", { filters: {}, distinct: [] })),
          Effect.map((summary) => summary.count),
        );
    }),
  );
}
