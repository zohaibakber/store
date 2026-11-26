import { Query } from "@effect/ui";
import { FULL_INVALIDATION_KEY, type ReplicaKey } from "@store/contracts/replica";

export const replicaTags = (...keys: ReadonlyArray<ReplicaKey>) =>
  [...keys, FULL_INVALIDATION_KEY].map(Query.Tag);
