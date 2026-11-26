import { Query } from "@effect/ui";
import { InsightsContext, RestockPageRead, RestockPageRequest } from "@store/contracts";
import { INSIGHTS_KEY } from "@store/contracts/replica";
import * as Effect from "effect/Effect";

import { replicaRead } from "@/domain/ReplicaRead";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class RestockPage extends Query.Service<RestockPage>()("inventory/RestockPage", {
  ...replicaRead,
  args: { context: InsightsContext, request: RestockPageRequest },
  success: RestockPageRead,
  tags: replicaTags(INSIGHTS_KEY),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ insights }) =>
        (args) =>
          Effect.flatMap(insights, (client) => client("RestockPage", args)),
    ),
  );
}
