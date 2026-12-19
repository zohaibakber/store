import {
  finishPartitionDigestReport,
  makePartitionEntityHasher,
  makePartitionLeafOrderer,
  PARTITION_DIGEST_VERSION,
  partitionEntityRecord,
  partitionLeafOf,
  STOCK_MOVEMENT_ROW_VERSION,
  type PartitionEntity,
  type PartitionEntityDigest,
} from "@store/contracts";
import { syncEntityRows } from "@store/contracts/entity-rows";
import type { ReplicaDb } from "@store/sync/authority";
import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { scanById } from "./scan-by-id";

const PAGE_ROWS = 4_000;

const DEFAULT_DIGEST_CACHE_MAX_HITS = 256;

const DEFAULT_DIGEST_CACHE_MAX_AGE_MILLIS = 24 * 60 * 60_000;

const entityDigest = Effect.fnUntraced(function* (
  db: ReplicaDb,
  organizationId: string,
  entity: PartitionEntity,
): Effect.fn.Return<PartitionEntityDigest, EffectDrizzleQueryError> {
  const { table } = syncEntityRows[entity];
  const organization = eq(table.organizationId, organizationId);
  const bounds = yield* db.select({ total: count() }).from(table).where(organization).get();
  const entityCount = bounds?.total ?? 0;
  const hasher = makePartitionEntityHasher(entity, entityCount);
  if (entityCount === 0) return { count: 0, digest: hasher.finish() };

  const orderer = makePartitionLeafOrderer(hasher.push);
  const rowVersion =
    "rowVersion" in table
      ? sql`cast(${table.rowVersion} as integer)`
      : sql.raw(String(STOCK_MOVEMENT_ROW_VERSION));
  yield* scanById(PAGE_ROWS, (after, limit) =>
    db
      .select({ id: table.id, version: sql<string>`(${rowVersion}) || ''` })
      .from(table)
      .where(and(organization, after === undefined ? undefined : gt(table.id, after)))
      .orderBy(asc(table.id))
      .limit(limit)
      .all(),
  ).pipe(
    Stream.runForEachArray((rows) =>
      Effect.sync(() => {
        for (const row of rows) {
          orderer.push(row.id, partitionLeafOf(entity, row.id, row.version));
        }
      }),
    ),
  );
  orderer.finish();
  return { count: entityCount, digest: hasher.finish() };
});

export const partitionDigest = Effect.fn("Authority.partitionDigest")(function* (
  db: ReplicaDb,
  organizationId: string,
) {
  return yield* finishPartitionDigestReport(
    yield* Effect.all(partitionEntityRecord((entity) => entityDigest(db, organizationId, entity))),
  );
});

type AuthorityDigestCacheKey = {
  readonly organizationId: string;
  readonly epoch: string;
  readonly incarnation: string;
  readonly commitSequence: number;
  readonly digestVersion: typeof PARTITION_DIGEST_VERSION;
};

export type AuthorityDigestCacheOptions = {
  readonly maxHits?: number;
  readonly maxAgeMillis?: number;
};

type AuthorityDigestCacheStats = {
  readonly hits: number;
  readonly misses: number;
  readonly forcedRecomputations: number;
};

type DigestCacheEntry = {
  readonly key: AuthorityDigestCacheKey;
  readonly digest: string;
  readonly json: string;
  readonly computedAt: number;
  readonly hits: number;
};

type DigestCacheState = {
  readonly entry: DigestCacheEntry | undefined;
  readonly stats: AuthorityDigestCacheStats;
};

const EMPTY_CACHE_STATE: DigestCacheState = {
  entry: undefined,
  stats: { hits: 0, misses: 0, forcedRecomputations: 0 },
};

const sameCacheKey = (left: AuthorityDigestCacheKey, right: AuthorityDigestCacheKey) =>
  left.organizationId === right.organizationId &&
  left.epoch === right.epoch &&
  left.incarnation === right.incarnation &&
  left.commitSequence === right.commitSequence &&
  left.digestVersion === right.digestVersion;

type DigestCacheLookup =
  | { readonly _tag: "hit"; readonly json: string }
  | { readonly _tag: "miss" }
  | { readonly _tag: "forced"; readonly previousDigest: string };

export const makeAuthorityDigestCache = Effect.fnUntraced(function* (
  db: ReplicaDb,
  options?: AuthorityDigestCacheOptions,
) {
  const state = yield* Ref.make<DigestCacheState>(EMPTY_CACHE_STATE);
  const maxHits = options?.maxHits ?? DEFAULT_DIGEST_CACHE_MAX_HITS;
  const maxAgeMillis = options?.maxAgeMillis ?? DEFAULT_DIGEST_CACHE_MAX_AGE_MILLIS;

  const getJson = Effect.fn("Authority.digestCache.resolve")(function* (
    key: AuthorityDigestCacheKey,
  ) {
    const now = yield* Clock.currentTimeMillis;
    const lookup = yield* Ref.modify(
      state,
      (current): readonly [DigestCacheLookup, DigestCacheState] => {
        const entry = current.entry;
        if (entry === undefined || !sameCacheKey(entry.key, key)) {
          return [{ _tag: "miss" }, current];
        }
        if (
          entry.hits >= maxHits ||
          now < entry.computedAt ||
          now - entry.computedAt >= maxAgeMillis
        ) {
          return [{ _tag: "forced", previousDigest: entry.digest }, current];
        }
        return [
          { _tag: "hit", json: entry.json },
          {
            entry: { ...entry, hits: entry.hits + 1 },
            stats: { ...current.stats, hits: current.stats.hits + 1 },
          },
        ];
      },
    );

    if (lookup._tag === "hit") return lookup.json;

    const report = yield* partitionDigest(db, key.organizationId);
    const json = JSON.stringify(report);
    if (lookup._tag === "forced" && lookup.previousDigest !== report.digest) {
      yield* Effect.logWarning("authority.digest_cache_mismatch").pipe(
        Effect.annotateLogs({
          epoch: key.epoch,
          incarnation: key.incarnation,
          commitSequence: key.commitSequence,
          cachedDigest: lookup.previousDigest,
          recomputedDigest: report.digest,
        }),
      );
    }
    yield* Ref.update(state, (current) => ({
      entry: { key, digest: report.digest, json, computedAt: now, hits: 0 },
      stats: {
        hits: current.stats.hits,
        misses: current.stats.misses + (lookup._tag === "miss" ? 1 : 0),
        forcedRecomputations:
          current.stats.forcedRecomputations + (lookup._tag === "forced" ? 1 : 0),
      },
    }));
    return json;
  });

  return {
    getJson,
    invalidate: Ref.update(state, (current) => ({ ...current, entry: undefined })),
    stats: Effect.map(Ref.get(state), (current) => current.stats),
  };
});
