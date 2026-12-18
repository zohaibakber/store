import { MAX_IN_VALUES } from "@store/contracts/replica";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";

import { ReadError } from "./ReadError";

export const replicaRead = {
  error: ReadError,
  staleTime: "Infinity",
  idleTimeToLive: "5 minutes",
} as const;

export const ephemeralReplicaRead = {
  error: ReadError,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
} as const;

export const canonicalIds = <Id extends string>(ids: ReadonlyArray<Id>): ReadonlyArray<Id> =>
  Arr.sort(Arr.dedupe(ids), Order.String);

export const inChunks = <Id, A, E>(
  ids: ReadonlyArray<Id>,
  read: (chunk: ReadonlyArray<Id>) => Effect.Effect<A, E>,
) => Effect.forEach(Arr.chunksOf(ids, MAX_IN_VALUES), read, { concurrency: "unbounded" });
