import * as Iter from "effect/Iterable";
import * as Result from "effect/Result";

import { CATALOG_REFUSALS, CatalogRefusal } from "../catalog/refusal";

type CatalogStockBatch = {
  readonly productId: string;
  readonly packQuantity: number;
  readonly unitQuantity: number;
};

type CatalogCategoryProduct = {
  readonly categoryId: string;
};

const batchHasRemainingStock = (batch: {
  readonly packQuantity: number;
  readonly unitQuantity: number;
}) => batch.packQuantity > 0 || batch.unitQuantity > 0;

const productHasRemainingStock = (batches: Iterable<CatalogStockBatch>, productId: string) =>
  Iter.some(batches, (batch) => batch.productId === productId && batchHasRemainingStock(batch));

const categoryHasActiveProducts = (
  products: Iterable<CatalogCategoryProduct>,
  categoryId: string,
) => Iter.some(products, (product) => product.categoryId === categoryId);

export const checkCanDeleteCategory = (
  products: Iterable<CatalogCategoryProduct>,
  categoryId: string,
) =>
  Result.gen(function* () {
    if (categoryHasActiveProducts(products, categoryId)) {
      return yield* Result.fail(
        new CatalogRefusal({
          reason: "categoryHasProducts",
          message: CATALOG_REFUSALS.categoryHasProducts.message,
        }),
      );
    }
  });

export const checkCanDeleteProduct = (batches: Iterable<CatalogStockBatch>, productId: string) =>
  Result.gen(function* () {
    if (productHasRemainingStock(batches, productId)) {
      return yield* Result.fail(
        new CatalogRefusal({
          reason: "productHasStock",
          message: CATALOG_REFUSALS.productHasStock.message,
        }),
      );
    }
  });

export const checkCanChangeUnitsPerPack = (
  batches: Iterable<CatalogStockBatch>,
  productId: string,
) =>
  Result.gen(function* () {
    if (productHasRemainingStock(batches, productId)) {
      return yield* Result.fail(
        new CatalogRefusal({
          reason: "unitsPerPackWithStock",
          message: CATALOG_REFUSALS.unitsPerPackWithStock.message,
          field: "unitsPerPack",
        }),
      );
    }
  });

export const checkCanDeleteBatch = (batch: {
  readonly packQuantity: number;
  readonly unitQuantity: number;
}) =>
  Result.gen(function* () {
    if (batchHasRemainingStock(batch)) {
      return yield* Result.fail(
        new CatalogRefusal({
          reason: "batchHasStock",
          message: CATALOG_REFUSALS.batchHasStock.message,
        }),
      );
    }
  });

export const createdMutationMetadata = (
  actor: {
    readonly organizationId: string;
    readonly userId: string;
    readonly deviceId: string;
  },
  ids: { readonly now: () => number; readonly operationId: () => string },
) => {
  const now = ids.now();
  return {
    organizationId: actor.organizationId,
    createdByUserId: actor.userId,
    updatedByUserId: actor.userId,
    deviceId: actor.deviceId,
    operationId: ids.operationId(),
    rowVersion: 1,
    createdAt: now,
    updatedAt: now,
  } as const;
};

export const updatedMutationMetadata = (
  actor: {
    readonly userId: string;
    readonly deviceId: string;
    readonly rowVersion: number;
  },
  ids: { readonly now: () => number; readonly operationId: () => string },
) => ({
  updatedByUserId: actor.userId,
  deviceId: actor.deviceId,
  operationId: ids.operationId(),
  rowVersion: actor.rowVersion + 1,
  updatedAt: ids.now(),
});
