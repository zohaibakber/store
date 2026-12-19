import {
  authorityChanges,
  authorityState,
  authorityTransactions,
  downloadLeases,
  importParts,
  snapshotParts,
  snapshots,
} from "@store/db/authority.schema";
import type { ReplicaDb } from "@store/sync/authority";
import { and, asc, desc, eq, gt, inArray, lte, max, min, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { AuthorityEngine } from "./engine";
import { isFresh, type AuthoritySnapshots, type SnapshotPolicy } from "./snapshots";

export type MaintenancePolicy = SnapshotPolicy & {
  readonly budgetMillis: number;
  readonly minimumRetainedTransactions: number;
  readonly deleteBatchTransactions: number;
  readonly deleteBatchesPerStep: number;
  readonly expiredLeaseBatchRows: number;
  readonly retainedPublishedSnapshots: number;
  readonly prunedSnapshotsPerStep: number;
  readonly snapshotRowDeleteBatchRows: number;
  readonly abandonedImportMillis: number;
  readonly abandonedImportBatchParts: number;
};

export type MaintenanceReport = {
  readonly floorBefore: string;
  readonly floorAfter: string;
  readonly deletedTransactions: number;
  readonly expiredLeases: number;
  readonly prunedSnapshots: number;
  readonly builtSnapshot: boolean;
  readonly sweptImportParts: number;
  readonly more: boolean;
};

export const makeAuthorityMaintenance = (
  engine: AuthorityEngine,
  db: ReplicaDb,
  snapshotsOf: AuthoritySnapshots,
) => {
  const expireLeases = Effect.fn("AuthorityMaintenance.expireLeases")(function* (
    now: number,
    limit: number,
  ) {
    const expired = db
      .select({ replicaId: downloadLeases.replicaId })
      .from(downloadLeases)
      .where(lte(downloadLeases.expiresAt, now))
      .limit(limit);
    const deleted = yield* db
      .delete(downloadLeases)
      .where(inArray(downloadLeases.replicaId, expired))
      .returning({ replicaId: downloadLeases.replicaId })
      .all();
    return deleted.length;
  });

  const pruneSnapshots = Effect.fn("AuthorityMaintenance.pruneSnapshots")(function* (
    policy: MaintenancePolicy,
  ) {
    const candidates = yield* db
      .select({ snapshotId: snapshots.snapshotId })
      .from(snapshots)
      .orderBy(desc(snapshots.horizon), asc(snapshots.snapshotId))
      .limit(policy.prunedSnapshotsPerStep)
      .offset(policy.retainedPublishedSnapshots)
      .all();
    let pruned = 0;
    let budget = policy.snapshotRowDeleteBatchRows;
    for (const { snapshotId } of candidates) {
      if (budget <= 0) return { pruned, more: pruned > 0 };
      const leased = yield* db
        .select({ replicaId: downloadLeases.replicaId })
        .from(downloadLeases)
        .where(eq(downloadLeases.snapshotId, snapshotId))
        .limit(1)
        .get();
      if (leased !== undefined) continue;
      const doomed = yield* db
        .select({ partNumber: snapshotParts.partNumber })
        .from(snapshotParts)
        .where(eq(snapshotParts.snapshotId, snapshotId))
        .orderBy(asc(snapshotParts.partNumber))
        .limit(budget + 1)
        .all();
      const deleting = Math.min(doomed.length, budget);
      const lastDoomed = doomed[deleting - 1];
      if (lastDoomed !== undefined) {
        yield* db
          .delete(snapshotParts)
          .where(
            and(
              eq(snapshotParts.snapshotId, snapshotId),
              lte(snapshotParts.partNumber, lastDoomed.partNumber),
            ),
          );
      }
      budget -= deleting;
      if (doomed.length > deleting) return { pruned, more: true };
      yield* db.delete(snapshots).where(eq(snapshots.snapshotId, snapshotId));
      pruned += 1;
    }
    return { pruned, more: pruned > 0 && candidates.length === policy.prunedSnapshotsPerStep };
  });

  const trimHistory = Effect.fn("AuthorityMaintenance.trimHistory")(function* (
    floor: number,
    policy: MaintenancePolicy,
    deadline: number,
  ) {
    let deleted = 0;
    for (let batch = 0; batch < policy.deleteBatchesPerStep; batch += 1) {
      const picked = yield* db
        .select({ commitSequence: authorityTransactions.commitSequence })
        .from(authorityTransactions)
        .where(lte(authorityTransactions.commitSequence, floor))
        .orderBy(asc(authorityTransactions.commitSequence))
        .limit(policy.deleteBatchTransactions)
        .all();
      const last = picked.at(-1);
      if (last !== undefined) {
        yield* db
          .delete(authorityChanges)
          .where(lte(authorityChanges.commitSequence, last.commitSequence));
        yield* db
          .delete(authorityTransactions)
          .where(lte(authorityTransactions.commitSequence, last.commitSequence));
      }
      deleted += picked.length;
      if (picked.length < policy.deleteBatchTransactions) return { deleted, more: false };
      if ((yield* Clock.currentTimeMillis) >= deadline) return { deleted, more: true };
    }
    const remains = yield* db
      .select({ commitSequence: authorityTransactions.commitSequence })
      .from(authorityTransactions)
      .where(lte(authorityTransactions.commitSequence, floor))
      .limit(1)
      .get();
    return { deleted, more: remains !== undefined };
  });

  const sweepImports = Effect.fn("AuthorityMaintenance.sweepImports")(function* (
    now: number,
    policy: MaintenancePolicy,
  ) {
    const stale = db
      .select({ importId: importParts.importId, partNumber: importParts.partNumber })
      .from(importParts)
      .where(lte(importParts.receivedAt, now - policy.abandonedImportMillis))
      .orderBy(asc(importParts.receivedAt))
      .limit(policy.abandonedImportBatchParts);
    const deleted = yield* db
      .delete(importParts)
      .where(inArray(sql`(${importParts.importId}, ${importParts.partNumber})`, stale))
      .returning({ partNumber: importParts.partNumber })
      .all();
    return deleted.length;
  });

  return {
    run: Effect.fn("AuthorityMaintenance.run")(function* (now: number, policy: MaintenancePolicy) {
      return yield* engine.transact(
        Effect.gen(function* () {
          const deadline = (yield* Clock.currentTimeMillis) + policy.budgetMillis;
          const state = yield* engine.loadState;
          const sweptImportParts = yield* sweepImports(now, policy);
          if (state === undefined) {
            return {
              floorBefore: "0",
              floorAfter: "0",
              deletedTransactions: 0,
              expiredLeases: 0,
              prunedSnapshots: 0,
              builtSnapshot: false,
              sweptImportParts,
              more: sweptImportParts === policy.abandonedImportBatchParts,
            } satisfies MaintenanceReport;
          }
          const expiredLeases = yield* expireLeases(now, policy.expiredLeaseBatchRows);
          const newest = yield* snapshotsOf.newest;
          const builtSnapshot = !isFresh(state.commitSequence, newest, now, policy);
          if (builtSnapshot) yield* snapshotsOf.build(state, now, policy);
          const pruning = yield* pruneSnapshots(policy);
          const snapshotHorizon =
            (yield* db
              .select({ horizon: max(snapshots.horizon) })
              .from(snapshots)
              .get())?.horizon ?? 0;
          const leaseHorizon =
            (yield* db
              .select({ horizon: min(downloadLeases.pinnedHorizon) })
              .from(downloadLeases)
              .where(gt(downloadLeases.expiresAt, now))
              .get())?.horizon ?? state.commitSequence;
          const floorAfter = Math.max(
            Math.min(
              snapshotHorizon,
              leaseHorizon,
              Math.max(0, state.commitSequence - policy.minimumRetainedTransactions),
            ),
            state.retentionFloor,
          );
          yield* db
            .update(authorityState)
            .set({ retentionFloor: floorAfter, maintainedAt: now })
            .where(eq(authorityState.id, state.id));
          const trimmed = yield* trimHistory(floorAfter, policy, deadline);
          return {
            floorBefore: String(state.retentionFloor),
            floorAfter: String(floorAfter),
            deletedTransactions: trimmed.deleted,
            expiredLeases,
            prunedSnapshots: pruning.pruned,
            builtSnapshot,
            sweptImportParts,
            more:
              pruning.more ||
              trimmed.more ||
              expiredLeases === policy.expiredLeaseBatchRows ||
              sweptImportParts === policy.abandonedImportBatchParts,
          } satisfies MaintenanceReport;
        }),
      );
    }),

    pendingWork: Effect.gen(function* () {
      const lease = yield* db
        .select({ replicaId: downloadLeases.replicaId })
        .from(downloadLeases)
        .limit(1)
        .get();
      if (lease !== undefined) return true;
      const part = yield* db
        .select({ importId: importParts.importId })
        .from(importParts)
        .limit(1)
        .get();
      return part !== undefined;
    }).pipe(Effect.withSpan("AuthorityMaintenance.pendingWork")),
  };
};
