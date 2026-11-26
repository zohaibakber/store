import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

import { RecentProduct, rememberRecentProduct } from "@/domain/RecentProduct";

const RecentProducts = Schema.Array(RecentProduct);

const recentProductsKey = (workspace: string) => `store.recent-products.${workspace}`;

const RecentProductsProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadRecentProducts: { recents: RecentProducts },
  RequestedRememberRecentProduct: { product: RecentProduct },
});

export class LoadRecentProducts extends Command.Service<LoadRecentProducts>()(
  "workspace/LoadRecentProducts",
  { args: { workspace: Schema.String }, success: RecentProductsProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const stored = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        RecentProducts,
      );
      return ({ workspace }) =>
        stored.get(recentProductsKey(workspace)).pipe(
          Effect.map(Option.getOrElse((): ReadonlyArray<RecentProduct> => [])),
          Effect.orElseSucceed((): ReadonlyArray<RecentProduct> => []),
          Effect.map((recents) =>
            RecentProductsProviderMessage.CompletedLoadRecentProducts({ recents }),
          ),
        );
    }),
  );
}

export class SaveRecentProducts extends Command.Service<SaveRecentProducts>()(
  "workspace/SaveRecentProducts",
  { args: { workspace: Schema.String, recents: RecentProducts }, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const stored = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        RecentProducts,
      );
      return ({ workspace, recents }) =>
        Effect.ignore(stored.set(recentProductsKey(workspace), recents));
    }),
  );
}

export const RecentProductsProvider = Html.component({
  name: "RecentProductsProvider",
  props: Schema.Struct({ workspace: Schema.String }),
  model: Schema.Struct({ recents: RecentProducts, loaded: Schema.Boolean }),
  message: RecentProductsProviderMessage,
  shares: {
    value: ({ model }) => model.recents,
    schema: RecentProducts,
    receives: ["RequestedRememberRecentProduct"],
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ recents: [], loaded: false }).run(
      LoadRecentProducts.make({ workspace: $.props.workspace }),
    ),
  update: ($, message) =>
    RecentProductsProviderMessage.match(message, {
      CompletedLoadRecentProducts: ({ recents }) => $.evolve({ recents, loaded: true }),
      RequestedRememberRecentProduct: ({ product }) => {
        const recents = rememberRecentProduct($.model.recents, product);
        return $.evolve({ recents }).run(
          SaveRecentProducts.make({ workspace: $.props.workspace, recents }).pipe(Command.asNoop),
        );
      },
    }),
  parts: (_, model) => ({ ready: model.loaded }),
});
