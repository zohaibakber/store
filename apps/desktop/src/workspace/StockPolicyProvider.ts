import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { StockPolicy } from "@store/contracts";
import { DEFAULT_STOCK_POLICY } from "@store/services/insights";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

const STOCK_POLICY_KEY = "tabaaq.stock-policy.v2";

const StockPolicyProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadStockPolicy: { policy: StockPolicy },
  RequestedStockPolicy: { policy: StockPolicy },
});

export class LoadStockPolicy extends Command.Service<LoadStockPolicy>()(
  "workspace/LoadStockPolicy",
  { args: {}, success: StockPolicyProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const policies = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, StockPolicy);
      return () =>
        policies.get(STOCK_POLICY_KEY).pipe(
          Effect.map(Option.getOrElse(() => DEFAULT_STOCK_POLICY)),
          Effect.orElseSucceed(() => DEFAULT_STOCK_POLICY),
          Effect.map((policy) => StockPolicyProviderMessage.CompletedLoadStockPolicy({ policy })),
        );
    }),
  );
}

export class SaveStockPolicy extends Command.Service<SaveStockPolicy>()(
  "workspace/SaveStockPolicy",
  { args: { policy: StockPolicy }, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const policies = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, StockPolicy);
      return ({ policy }) => Effect.ignore(policies.set(STOCK_POLICY_KEY, policy));
    }),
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
  update: ($, message) =>
    StockPolicyProviderMessage.match(message, {
      CompletedLoadStockPolicy: ({ policy }) => $.evolve({ policy, loaded: true }),
      RequestedStockPolicy: ({ policy }) =>
        $.evolve({ policy }).run(SaveStockPolicy.make({ policy }).pipe(Command.asNoop)),
    }),
  parts: (_, model) => ({ ready: model.loaded }),
});
