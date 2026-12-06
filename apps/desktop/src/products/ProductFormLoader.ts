import type { ProductSuggestions } from "@store/contracts";

import { facetsFrom } from "@/inventory/product-list";

export const suggestionsFrom = (summary: {
  readonly distinct: Parameters<typeof facetsFrom>[0]["distinct"];
}): ProductSuggestions => {
  const facets = facetsFrom(summary);
  return { names: facets.name, aisles: facets.aisle, compositions: facets.composition };
};
