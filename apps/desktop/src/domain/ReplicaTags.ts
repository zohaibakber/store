import { Query } from "@effect/ui";
import type { SyncEntity } from "@store/contracts";
import { entityKey, FULL_INVALIDATION_KEY, type ReplicaKey } from "@store/contracts/replica";
import * as Option from "effect/Option";

export const replicaTags = (...keys: ReadonlyArray<ReplicaKey>) =>
  [...keys, FULL_INVALIDATION_KEY].map(Query.Tag);

const DETAIL_RELATED = {
  product: ["batch", "category"],
  invoice: ["invoiceItem"],
  purchaseOrder: ["purchaseOrderItem", "stockMovement"],
} as const satisfies Partial<Record<SyncEntity, ReadonlyArray<SyncEntity>>>;

export type DetailEntity = keyof typeof DETAIL_RELATED;

const isDetailEntity = (name: string): name is DetailEntity => Object.hasOwn(DETAIL_RELATED, name);

export const detailTags = (entity: DetailEntity) =>
  replicaTags(...DETAIL_RELATED[entity].map(entityKey));

export const detailRowOf = (
  key: ReplicaKey,
): Option.Option<{ readonly entity: DetailEntity; readonly id: string }> => {
  const split = key.indexOf(":");
  if (split < 0) return Option.none();
  const entity = key.slice(0, split);
  return isDetailEntity(entity) ? Option.some({ entity, id: key.slice(split + 1) }) : Option.none();
};

export const SyncActivityTag = Query.Tag("syncActivity");

export const StaffEventsTag = Query.Tag("staffEvents");
