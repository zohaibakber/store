import { Command } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class RetrySync extends Command.Service<RetrySync>()("inventory/RetrySync", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ retryRecovery, wake }) =>
        () =>
          Effect.andThen(retryRecovery, wake),
    ),
  );
}

export class WakeSync extends Command.Service<WakeSync>()("inventory/WakeSync", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ wake }) =>
        () =>
          wake,
    ),
  );
}
