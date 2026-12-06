import { type Product, ProductId } from "@store/contracts";
import * as Schema from "effect/Schema";

export const RecentProduct = Schema.Struct({
  id: ProductId,
  name: Schema.String,
  strength: Schema.NullOr(Schema.String),
  categoryName: Schema.String,
});
export type RecentProduct = typeof RecentProduct.Type;

export const recentProductOf = (product: Product): RecentProduct => ({
  id: product.id,
  name: product.name,
  strength: product.strength,
  categoryName: product.category.name,
});

export const RECENT_PRODUCT_LIMIT = 8;

export const rememberRecentProduct = (
  recents: ReadonlyArray<RecentProduct>,
  entry: RecentProduct,
): ReadonlyArray<RecentProduct> =>
  [entry, ...recents.filter((recent) => recent.id !== entry.id)].slice(0, RECENT_PRODUCT_LIMIT);
