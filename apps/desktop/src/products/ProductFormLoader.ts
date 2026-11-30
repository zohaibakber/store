import type { ProductSuggestions } from "@store/contracts";
import { PRODUCT_FACET_COLUMNS } from "@store/contracts/replica";

import { facetsFrom } from "@/inventory/product-list";
import { Categories } from "@/queries/Categories";
import { ProductSummary } from "@/queries/ProductSummary";

export const categoriesQuery = { query: Categories, args: () => ({}) };

export const facetsQuery = {
  query: ProductSummary,
  args: () => ({ filters: {}, distinct: PRODUCT_FACET_COLUMNS }),
};

export const suggestionsFrom = (summary: {
  readonly distinct: Parameters<typeof facetsFrom>[0]["distinct"];
}): ProductSuggestions => {
  const facets = facetsFrom(summary);
  return { names: facets.name, aisles: facets.aisle, compositions: facets.composition };
};
