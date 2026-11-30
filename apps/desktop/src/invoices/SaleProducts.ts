import type { Product } from "@store/contracts";
import type { BatchRow, CategoryRow, ProductRow } from "@store/contracts/entity-rows";
import * as Arr from "effect/Array";

export const productsWithStock = ({
  batches,
  categories,
  products,
}: {
  readonly products: ReadonlyArray<typeof ProductRow.Type>;
  readonly categories: ReadonlyArray<typeof CategoryRow.Type>;
  readonly batches: ReadonlyArray<typeof BatchRow.Type>;
}): ReadonlyArray<Product> => {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const batchesByProduct = Arr.groupBy(batches, (batch) => batch.productId);
  return products.flatMap((row) => {
    const category = categoryById.get(row.categoryId);
    return category === undefined
      ? []
      : [{ ...row, category, batches: batchesByProduct[row.id] ?? [] }];
  });
};
