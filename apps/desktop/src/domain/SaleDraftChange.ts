import { UiSchema } from "@effect/ui";
import { InvoiceId, ProductId } from "@store/contracts";
import * as Schema from "effect/Schema";

import {
  activateSaleDraft,
  activateSaleDraftAt,
  addSaleProduct,
  cycleSaleDraft,
  removeSaleLine,
  SaleDraft,
  SaleDraftLine,
  setSaleCustomer,
  setSaleDiscount,
  setSaleLineUnit,
  updateSaleLine,
  receiveSaleDraft,
  type SaleDrafts,
} from "@/lib/sale-drafts";

export const SaleDraftChange = UiSchema.TaggedEnum({
  ActivateDraft: { id: InvoiceId },
  ActivateDraftAt: { index: Schema.Int },
  CycleDraft: { step: Schema.Literals([1, -1]) },
  ReceiveDraft: { draft: SaleDraft },
  AddProduct: { id: InvoiceId, productId: ProductId, quantity: Schema.Finite },
  UpdateLine: {
    key: SaleDraftLine.fields.key,
    batchId: Schema.optionalKey(SaleDraftLine.fields.batchId),
    quantity: Schema.optionalKey(SaleDraftLine.fields.quantity),
    price: Schema.optionalKey(SaleDraftLine.fields.price),
  },
  SetLineUnit: { key: SaleDraftLine.fields.key, quantityUnit: SaleDraftLine.fields.quantityUnit },
  RemoveLine: { key: SaleDraftLine.fields.key },
  SetCustomer: { id: InvoiceId, customerName: Schema.String },
  SetDiscount: { id: InvoiceId, bulkDiscount: Schema.NullOr(Schema.Finite) },
});
export type SaleDraftChange = typeof SaleDraftChange.Type;

export const applySaleDraftChange = (state: SaleDrafts, change: SaleDraftChange): SaleDrafts =>
  SaleDraftChange.match(change, {
    ActivateDraft: ({ id }) => activateSaleDraft(state, id),
    ActivateDraftAt: ({ index }) => activateSaleDraftAt(state, index),
    CycleDraft: ({ step }) => cycleSaleDraft(state, step),
    ReceiveDraft: ({ draft }) => receiveSaleDraft(state, draft),
    AddProduct: ({ id, productId, quantity }) => addSaleProduct(state, id, productId, quantity),
    UpdateLine: ({ key, ...changes }) => updateSaleLine(state, key, changes),
    SetLineUnit: ({ key, quantityUnit }) => setSaleLineUnit(state, key, quantityUnit),
    RemoveLine: ({ key }) => removeSaleLine(state, key),
    SetCustomer: ({ id, customerName }) => setSaleCustomer(state, id, customerName),
    SetDiscount: ({ id, bulkDiscount }) => setSaleDiscount(state, id, bulkDiscount),
  });
