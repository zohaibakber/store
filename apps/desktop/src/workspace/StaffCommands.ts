import { Command } from "@effect/ui";
import * as Effect from "effect/Effect";

import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class LockStaff extends Command.Service<LockStaff>()("workspace/LockStaff") {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        () =>
          command((store) => store("Lock", undefined)).pipe(Effect.ignore),
    ),
  );
}
