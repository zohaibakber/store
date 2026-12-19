import { InvoiceId, ProductId, PurchaseOrderId } from "@store/contracts";
import type { ReplicaKey } from "@store/contracts/replica";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { Query } from "effect/ui";

import { detailRowOf, type DetailEntity } from "@/domain/ReplicaTags";

import { InvoiceDetail } from "./InvoiceDetail";
import { InvoiceStaff } from "./InvoiceStaff";
import { ProductDetail } from "./ProductDetail";
import { PurchaseOrderDetail } from "./PurchaseOrderDetail";

const entriesOf = <Id extends string>(
  id: Schema.Codec<Id, string>,
  targets: (id: Id) => ReadonlyArray<Query.EntryTarget>,
) => {
  const decode = Schema.decodeUnknownOption(id);
  return (raw: string) =>
    decode(raw).pipe(
      Option.map(targets),
      Option.getOrElse(() => []),
    );
};

const ROW_ENTRIES = {
  product: entriesOf(ProductId, (id) => [ProductDetail.entry({ id })]),
  invoice: entriesOf(InvoiceId, (id) => [InvoiceDetail.entry({ id }), InvoiceStaff.entry({ id })]),
  purchaseOrder: entriesOf(PurchaseOrderId, (id) => [PurchaseOrderDetail.entry({ id })]),
} satisfies Record<DetailEntity, (id: string) => ReadonlyArray<Query.EntryTarget>>;

export const rowEntries = (keys: ReadonlyArray<ReplicaKey>): ReadonlyArray<Query.EntryTarget> =>
  Arr.flatMap(keys, (key) =>
    detailRowOf(key).pipe(
      Option.map(({ entity, id }) => ROW_ENTRIES[entity](id)),
      Option.getOrElse(() => []),
    ),
  );
