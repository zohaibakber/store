import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import type { AuthRepository } from "./repository";

export const SESSION_PRUNE_POLICY = {
  cronExpression: "23 * * * *",
  retainAfterExpiryMillis: Duration.toMillis(Duration.days(7)),
  batchRows: 500,
  maxBatches: 20,
} as const;

type SessionPruneProgress = {
  readonly deleted: number;
  readonly batches: number;
  readonly more: boolean;
};

export const pruneExpiredSessions = Effect.fn("AuthMaintenance.pruneExpiredSessions")(function* (
  repository: AuthRepository["Service"],
) {
  const { retainAfterExpiryMillis, batchRows, maxBatches } = SESSION_PRUNE_POLICY;
  const expiredBefore = (yield* Clock.currentTimeMillis) - retainAfterExpiryMillis;
  let deleted = 0;
  let batches = 0;
  let lastBatch = 0;
  while (batches < maxBatches) {
    lastBatch = yield* repository.pruneExpiredSessions({ expiredBefore, limit: batchRows });
    deleted += lastBatch;
    batches += 1;
    if (lastBatch < batchRows) break;
  }
  return {
    deleted,
    batches,
    more: lastBatch >= batchRows,
  } satisfies SessionPruneProgress;
});
