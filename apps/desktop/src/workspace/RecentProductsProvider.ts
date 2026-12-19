import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { RecentProduct, rememberRecentProduct } from "@/domain/RecentProduct";
import { schemaStore } from "@/lib/kv";

const RecentProducts = Schema.Array(RecentProduct);

const recentProductsKey = (workspace: string) => `store.recent-products.${workspace}`;

export const RecentProductsProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadRecentProducts: { recents: RecentProducts },
  RequestedRememberRecentProduct: { product: RecentProduct },
});

class LoadRecentProducts extends Command.Service<LoadRecentProducts>()(
  "workspace/LoadRecentProducts",
  { args: { workspace: Schema.String }, success: RecentProductsProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(RecentProducts),
      (stored) =>
        ({ workspace }) =>
          stored
            .readOr(recentProductsKey(workspace), [])
            .pipe(
              Effect.map((recents) =>
                RecentProductsProviderMessage.CompletedLoadRecentProducts({ recents }),
              ),
            ),
    ),
  );
}

class SaveRecentProducts extends Command.Service<SaveRecentProducts>()(
  "workspace/SaveRecentProducts",
  { args: { workspace: Schema.String, recents: RecentProducts } },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(RecentProducts),
      (stored) =>
        ({ workspace, recents }) =>
          stored.write(recentProductsKey(workspace), recents),
    ),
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
  update: {
    CompletedLoadRecentProducts: ($, { recents }) => $.evolve({ recents, loaded: true }),
    RequestedRememberRecentProduct: ($, { product }) => {
      const recents = rememberRecentProduct($.model.recents, product);
      return $.evolve({ recents }).run(
        SaveRecentProducts.make({ workspace: $.props.workspace, recents }),
      );
    },
  },
  parts: (_, model) => ({ ready: model.loaded }),
});

export const RecentProductsCommands = [LoadRecentProducts.layer, SaveRecentProducts.layer] as const;
