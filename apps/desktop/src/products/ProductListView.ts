import { productList, type ProductListView } from "@/components/products/list";
import type { ProductListRequest } from "@/inventory/product-list";
import { AppRoute } from "@/routes";

const ProductsRoute = AppRoute.subset(["Products"]);

export type ProductsSearch = (typeof ProductsRoute.Type)["search"];

export const viewOf = (search: ProductsSearch): ProductListView => ({
  ...productList.viewOf(search),
  category: search.category,
  aisle: search.aisle,
  composition: search.composition,
  strength: search.strength,
});

export const requestOf = (view: ProductListView): ProductListRequest => ({
  filters: {
    search: view.q,
    categoryId: view.category,
    aisle: view.aisle,
    composition: view.composition,
    strength: view.strength,
  },
  ...productList.requestPage(view),
});

export const searchOf = (view: ProductListView): ProductsSearch => {
  const { q, ...paging } = productList.searchOf(view);
  return {
    q,
    category: view.category,
    aisle: view.aisle,
    composition: view.composition,
    strength: view.strength,
    ...paging,
  };
};
