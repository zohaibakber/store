import { isValidDiscount, type Product } from "@store/contracts";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import {
  draftTotal,
  lineError,
  lineUnits,
  resolveSaleLine,
  saleItems,
  saleTotal,
  type ProductLookup,
} from "@/components/invoices/sale-line";
import type { SaleDraftTab } from "@/invoices/SaleDraftTabs";
import {
  activeSaleDraft,
  canOpenSaleDraft,
  quantitiesInOtherDrafts,
  saleDraftLabel,
  type SaleDrafts,
} from "@/lib/sale-drafts";

export const saleOf = (
  drafts: SaleDrafts,
  products: AsyncResult.AsyncResult<ReadonlyArray<Product>, unknown>,
) => {
  const draft = activeSaleDraft(drafts);
  const live = new Map<string, Product>(
    Option.getOrElse(AsyncResult.value(products), (): ReadonlyArray<Product> => []).map(
      (product) => [product.id, product],
    ),
  );
  const settled = AsyncResult.isSuccess(products) && !AsyncResult.isWaiting(products);
  const lookup: ProductLookup = (id) => live.get(id) ?? (settled ? undefined : "loading");
  const elsewhere = quantitiesInOtherDrafts(drafts, draft.id);
  const lines = draft.lines.map((line) =>
    resolveSaleLine(line, lookup, elsewhere.get(line.productId)),
  );
  const errors = lines.map(lineError);
  const subtotal = saleTotal(lines, 0);
  const total = saleTotal(lines, draft.bulkDiscount);
  const validBulkDiscount = isValidDiscount(draft.bulkDiscount);
  const tabs: ReadonlyArray<SaleDraftTab> = drafts.drafts.map((open) => ({
    id: open.id,
    label: saleDraftLabel(open),
    lineCount: open.lines.length,
    total: open.id === draft.id ? total : draftTotal(open, lookup),
  }));
  return {
    draft,
    lines,
    errors,
    subtotal,
    total,
    discountTotal: subtotal - total,
    unitCount: lines.reduce((sum, line) => sum + lineUnits(line), 0),
    validBulkDiscount,
    canSubmit: lines.length > 0 && errors.every((error) => error === null) && validBulkDiscount,
    canOpenDraft: canOpenSaleDraft(drafts),
    tabs,
    items: isValidDiscount(draft.bulkDiscount) ? saleItems(lines, draft.bulkDiscount) : null,
  };
};

export const SALE_ISSUED_TOAST_PREFIX = "sale-issued-";
