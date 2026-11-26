import { Query } from "@effect/ui";
import { InsightsContext, InsightsSummaryRead } from "@store/contracts";
import { INSIGHTS_KEY } from "@store/contracts/replica";
import * as Effect from "effect/Effect";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class InsightsSummary extends Query.Service<InsightsSummary>()("inventory/InsightsSummary", {
  ...replicaRead,
  args: { context: InsightsContext },
  success: InsightsSummaryRead,
  refetchInterval: "15 minutes",
  tags: replicaTags(INSIGHTS_KEY),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ insights }) =>
        (args) =>
          Effect.flatMap(insights, (client) => client("InsightsSummary", args)),
    ),
  );
}
