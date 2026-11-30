import { Command } from "@effect/ui";
import * as Effect from "effect/Effect";

import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export class RetrySync extends Command.Service<RetrySync>()("inventory/RetrySync") {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ retryRecovery, wake }) =>
        () =>
          Effect.andThen(retryRecovery, wake),
    ),
  );
}

export class WakeSync extends Command.Service<WakeSync>()("inventory/WakeSync") {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ wake }) =>
        () =>
          wake,
    ),
  );
}
