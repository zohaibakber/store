import { Query } from "@effect/ui";
import { StaffEvent } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { StaffEventsTag } from "@/domain/ReplicaTags";
import { failureSurface } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class StaffEventsFailed extends Schema.TaggedError<StaffEventsFailed>()(
  "StaffEventsFailed",
  { message: Schema.String },
) {}

export class StaffEvents extends Query.Service<StaffEvents>()("inventory/StaffEvents", {
  error: StaffEventsFailed,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
  args: {},
  success: Schema.Array(StaffEvent),
  tags: [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        () =>
          command((store) => store("StaffEvents", undefined)).pipe(
            Effect.mapError(
              (failure) => new StaffEventsFailed({ message: failureSurface(failure).message }),
            ),
          ),
    ),
  );
}
