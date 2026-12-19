import {
  InsightsContext,
  MAX_PRODUCT_INSIGHT_IDS,
  ProductId,
  ProductInsight as ProductInsightRecord,
} from "@store/contracts";
import { INSIGHTS_KEY } from "@store/contracts/replica";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Query } from "effect/ui";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class ProductInsightsBatch extends Query.Service<ProductInsightsBatch>()(
  "inventory/ProductInsightsBatch",
  {
    ...replicaRead,
    args: { ids: Schema.Array(ProductId), context: InsightsContext },
    success: Schema.Array(ProductInsightRecord),
    tags: replicaTags(INSIGHTS_KEY),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ insights }) =>
        ({ ids, context }) =>
          ids.length === 0
            ? Effect.succeed([])
            : Effect.flatMap(insights, (client) =>
                Effect.forEach(
                  Arr.chunksOf(ids, MAX_PRODUCT_INSIGHT_IDS),
                  (chunk) => client("ProductInsights", { context, ids: chunk }),
                  { concurrency: "unbounded" },
                ),
              ).pipe(Effect.map((reads) => reads.flatMap((read) => read.insights))),
    ),
  );
}
