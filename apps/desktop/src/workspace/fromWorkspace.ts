import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";

export const fromWorkspace = <A>(
  pick: (workspace: InventoryWorkspace["Service"]) => Stream.Stream<A>,
) => Stream.unwrap(Effect.map(InventoryWorkspace, pick));
