import { StockPolicy } from "@store/contracts";
import { DEFAULT_STOCK_POLICY } from "@store/services/insights";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { schemaStore } from "@/lib/kv";

const STOCK_POLICY_KEY = "tabaaq.stock-policy.v2";

export const StockPolicyProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadStockPolicy: { policy: StockPolicy },
  RequestedStockPolicy: { policy: StockPolicy },
});

class LoadStockPolicy extends Command.Service<LoadStockPolicy>()("workspace/LoadStockPolicy", {
  success: StockPolicyProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(StockPolicy),
      (policies) => () =>
        policies
          .readOr(STOCK_POLICY_KEY, DEFAULT_STOCK_POLICY)
          .pipe(
            Effect.map((policy) => StockPolicyProviderMessage.CompletedLoadStockPolicy({ policy })),
          ),
    ),
  );
}

class SaveStockPolicy extends Command.Service<SaveStockPolicy>()("workspace/SaveStockPolicy", {
  args: { policy: StockPolicy },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(StockPolicy),
      (policies) =>
        ({ policy }) =>
          policies.write(STOCK_POLICY_KEY, policy),
    ),
  );
}

export const StockPolicyProvider = Html.component({
  name: "StockPolicyProvider",
  model: Schema.Struct({ policy: StockPolicy, loaded: Schema.Boolean }),
  message: StockPolicyProviderMessage,
  shares: {
    value: ({ model }) => model.policy,
    schema: StockPolicy,
    receives: ["RequestedStockPolicy"],
  },
  restore: false,
}).make({
  init: ($) => $.set({ policy: DEFAULT_STOCK_POLICY, loaded: false }).run(LoadStockPolicy.make()),
  update: {
    CompletedLoadStockPolicy: ($, { policy }) => $.evolve({ policy, loaded: true }),
    RequestedStockPolicy: ($, { policy }) =>
      $.evolve({ policy }).run(SaveStockPolicy.make({ policy })),
  },
  parts: (_, model) => ({ ready: model.loaded }),
});

export const StockPolicyCommands = [LoadStockPolicy.layer, SaveStockPolicy.layer] as const;
