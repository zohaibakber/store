import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { type Money, roundedMoney } from "../store/pricing";
import { baseUnitsOf } from "../store/stock";
import type { SyncProtocolCode } from "../sync/protocol";
import { CATALOG_REFUSALS, CatalogRefusal } from "./refusal";

export const PURCHASE_ORDER_STATUSES = ["draft", "sent", "closed", "cancelled"] as const;
export const PurchaseOrderStatus = Schema.Literals(PURCHASE_ORDER_STATUSES);
export type PurchaseOrderStatus = typeof PurchaseOrderStatus.Type;

export const PurchaseOrderQuantityType = Schema.Literals(["unit", "pack"]);
export type PurchaseOrderQuantityType = typeof PurchaseOrderQuantityType.Type;

export const PURCHASING_SCHEMA_VERSION = 2;

export const ACTIVE_REPLICA_WINDOW_MILLIS = 14 * 24 * 60 * 60_000;

const purchaseOrderTransitions = {
  draft: ["sent", "cancelled"],
  sent: ["closed", "cancelled"],
  closed: [],
  cancelled: [],
} as const satisfies Record<PurchaseOrderStatus, ReadonlyArray<PurchaseOrderStatus>>;

export const isPurchaseOrderOpen = (status: PurchaseOrderStatus): boolean => {
  switch (status) {
    case "draft":
    case "sent":
      return true;
    case "closed":
    case "cancelled":
      return false;
  }
};

export const OPEN_PURCHASE_ORDER_STATUSES: ReadonlyArray<PurchaseOrderStatus> =
  PURCHASE_ORDER_STATUSES.filter(isPurchaseOrderOpen);

export const canMovePurchaseOrder = (from: PurchaseOrderStatus, to: PurchaseOrderStatus): boolean =>
  from === to
    ? isPurchaseOrderOpen(from)
    : purchaseOrderTransitions[from].some((next) => next === to);

type PurchaseOrderLineQuantity = {
  readonly quantity: number;
  readonly quantityType: PurchaseOrderQuantityType;
};

export const purchaseOrderLineBaseUnits = (
  line: PurchaseOrderLineQuantity,
  unitsPerPack: number,
): number => {
  switch (line.quantityType) {
    case "pack":
      return baseUnitsOf({ packQuantity: line.quantity, unitQuantity: 0 }, unitsPerPack);
    case "unit":
      return line.quantity;
  }
};

export const purchaseOrderLineTotal = (
  line: PurchaseOrderLineQuantity & { readonly packCost: Money | null },
  unitsPerPack: number,
): Money | null => {
  if (line.packCost === null) return null;
  return roundedMoney(
    line.quantityType === "pack"
      ? line.quantity * line.packCost
      : (line.quantity * line.packCost) / unitsPerPack,
  );
};

type PurchaseOrderLineReceipt = {
  readonly baseUnitQuantity: number;
  readonly receivedBaseUnits: number;
};

export const purchaseOrderLineRemaining = (line: PurchaseOrderLineReceipt): number =>
  Math.max(0, line.baseUnitQuantity - line.receivedBaseUnits);

const PURCHASE_ORDER_PROGRESSES = [
  "draft",
  "sent",
  "partlyReceived",
  "received",
  "closed",
  "cancelled",
] as const;
export type PurchaseOrderProgress = (typeof PURCHASE_ORDER_PROGRESSES)[number];

export const purchaseOrderProgress = (
  status: PurchaseOrderStatus,
  lines: Iterable<PurchaseOrderLineReceipt>,
): PurchaseOrderProgress => {
  switch (status) {
    case "closed":
    case "cancelled":
      return status;
    case "draft":
    case "sent": {
      let lineCount = 0;
      let touched = 0;
      let complete = 0;
      for (const line of lines) {
        lineCount += 1;
        if (line.receivedBaseUnits > 0) touched += 1;
        if (line.receivedBaseUnits >= line.baseUnitQuantity) complete += 1;
      }
      if (touched === 0) return status;
      return complete === lineCount ? "received" : "partlyReceived";
    }
  }
};

export const purchasingRejection = {
  supplierHasOrders: CATALOG_REFUSALS.supplierHasOrders,
  orderTransitionInvalid: CATALOG_REFUSALS.orderTransitionInvalid,
  orderNotOpen: CATALOG_REFUSALS.orderNotOpen,
  orderNotDraft: CATALOG_REFUSALS.orderNotDraft,
  orderHasItems: CATALOG_REFUSALS.orderHasItems,
  itemQuantityInvalid: {
    code: "PURCHASE_ORDER_ITEM_QUANTITY_INVALID",
    message: "The order line quantity does not match the product's units per pack.",
  },
  itemReceived: CATALOG_REFUSALS.itemReceived,
  receiptProductMismatch: {
    code: "PURCHASE_ORDER_RECEIPT_PRODUCT_MISMATCH",
    message: "The delivered batch is for a different product than the order line.",
  },
  receiptOnExistingBatch: {
    code: "INVALID_OPERATION",
    message: "A delivery can only be recorded when its batch is created.",
  },
} as const satisfies Record<string, { readonly code: SyncProtocolCode; readonly message: string }>;

export const staleReplicaRejection = (deviceLabel: string | null) =>
  ({
    code: "REPLICA_SCHEMA_OUTDATED",
    message: `Update Tabaaq on ${deviceLabel ?? "another device"} before using suppliers and purchase orders.`,
  }) as const satisfies { readonly code: SyncProtocolCode; readonly message: string };

export const purchasingBlockedByStaleReplica = (
  lowestActiveSchemaVersion: number | undefined,
): boolean =>
  lowestActiveSchemaVersion !== undefined && lowestActiveSchemaVersion < PURCHASING_SCHEMA_VERSION;

const refused = (
  reason: keyof typeof purchasingRejection & CatalogRefusal["reason"],
  message: string = purchasingRejection[reason].message,
) => Result.fail(new CatalogRefusal({ reason, message }));

export const checkCanDeleteSupplier = (hasOrders: boolean) =>
  hasOrders ? refused("supplierHasOrders") : Result.void;

export const checkCanCreateOrder = (status: PurchaseOrderStatus) =>
  status === "draft" ? Result.void : refused("orderTransitionInvalid");

export const checkOrderOpen = (status: PurchaseOrderStatus) =>
  isPurchaseOrderOpen(status) ? Result.void : refused("orderNotOpen");

export const checkCanMoveOrder = (
  from: PurchaseOrderStatus,
  to: PurchaseOrderStatus,
  invalidMessage?: string,
) =>
  Result.flatMap(checkOrderOpen(from), () =>
    canMovePurchaseOrder(from, to)
      ? Result.void
      : refused("orderTransitionInvalid", invalidMessage),
  );

export const checkLineUnreceived = (line: { readonly receivedBaseUnits: number }) =>
  line.receivedBaseUnits > 0 ? refused("itemReceived") : Result.void;

export const checkCanDeleteOrder = (
  order: { readonly status: PurchaseOrderStatus },
  lineCount: number,
) => {
  if (order.status !== "draft") return refused("orderNotDraft");
  return lineCount > 0 ? refused("orderHasItems") : Result.void;
};
