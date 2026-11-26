import { Query } from "@effect/ui";
import {
  InsightsContext,
  MAX_PRODUCT_INSIGHT_IDS,
  ProductId,
  ProductInsight as ProductInsightRecord,
  stockPolicyVersion,
} from "@store/contracts";
import { INSIGHTS_KEY } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Request from "effect/Request";
import * as RequestResolver from "effect/RequestResolver";
import * as Schema from "effect/Schema";

import { ReadError } from "@/domain/ReadError";
import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

const BATCH_DELAY = "15 millis";

class ProductInsightRequest extends Request.Class<
  { readonly productId: ProductId; readonly context: InsightsContext },
  ProductInsightRecord | null,
  ReadError
> {}

export class ProductInsight extends Query.Service<ProductInsight>()("inventory/ProductInsight", {
  ...replicaRead,
  args: { productId: ProductId, context: InsightsContext },
  success: Schema.NullOr(ProductInsightRecord),
  tags: replicaTags(INSIGHTS_KEY),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { insights } = yield* InventoryWorkspace;
      const resolver = RequestResolver.makeGrouped<ProductInsightRequest, string>({
        key: ({ request: { context } }) =>
          `${stockPolicyVersion(context.policy)}|${context.utcOffsetMinutes}`,
        resolver: (entries) =>
          Effect.flatMap(insights, (client) =>
            client("ProductInsights", {
              context: entries[0].request.context,
              ids: [...new Set(entries.map((entry) => entry.request.productId))],
            }),
          ).pipe(
            Effect.matchEffect({
              onFailure: (failure) =>
                Effect.sync(() => {
                  for (const entry of entries) entry.completeUnsafe(Exit.fail(failure));
                }),
              onSuccess: (read) =>
                Effect.sync(() => {
                  const found = new Map(
                    read.insights.map((insight) => [insight.productId, insight]),
                  );
                  for (const entry of entries) {
                    entry.completeUnsafe(Exit.succeed(found.get(entry.request.productId) ?? null));
                  }
                }),
            }),
          ),
      }).pipe(
        RequestResolver.setDelay(BATCH_DELAY),
        RequestResolver.batchN(MAX_PRODUCT_INSIGHT_IDS),
      );
      return ({ productId, context }) =>
        Effect.request(new ProductInsightRequest({ productId, context }), resolver);
    }),
  );
}
