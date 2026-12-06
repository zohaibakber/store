import { PURCHASE_ORDER_SORT_COLUMNS, type PurchaseOrderTab } from "@/inventory/list-request";
import { listView } from "@/lib/list-view";

export const purchaseOrderList = listView({
  sortColumns: PURCHASE_ORDER_SORT_COLUMNS,
  sort: "createdAt",
  desc: true,
});

export const DEFAULT_PURCHASE_ORDER_TAB: PurchaseOrderTab = "open";
