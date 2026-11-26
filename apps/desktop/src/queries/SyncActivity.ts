import { Query } from "@effect/ui";
import { FULL_INVALIDATION_KEY, ReplicaSyncActivity } from "@store/contracts/replica";
import * as Effect from "effect/Effect";

import { replicaRead } from "@/domain/ReplicaRead";
import { SyncActivityTag } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class SyncActivity extends Query.Service<SyncActivity>()("inventory/SyncActivity", {
  ...replicaRead,
  args: {},
  success: ReplicaSyncActivity,
  tags: [SyncActivityTag, Query.Tag(FULL_INVALIDATION_KEY)],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ store }) =>
        () =>
          Effect.flatMap(store, (client) => client("SyncActivity", undefined)),
    ),
  );
}
