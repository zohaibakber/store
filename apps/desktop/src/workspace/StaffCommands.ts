import { Command } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class LockStaff extends Command.Service<LockStaff>()("workspace/LockStaff", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        () =>
          command((store) => store("Lock", undefined)).pipe(Effect.ignore),
    ),
  );
}
