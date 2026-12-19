import {
  finishPartitionDigestReport,
  makePartitionEntityHasher,
  makePartitionLeafOrderer,
  PARTITION_DIGEST_VERSION,
  partitionEntityRecord,
  partitionLeafOf,
  STOCK_MOVEMENT_ROW_VERSION,
  type PartitionDigestReport,
  type PartitionEntity,
  type PartitionEntityDigest,
} from "@store/contracts";
import { syncEntityRows } from "@store/contracts/entity-rows";
import type { ReplicaDb } from "@store/sync/authority";
import { and, asc, count, eq, gt, max, min, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Clock from "effect/Clock";
import type * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

const PAGE_ROWS = 4_000;

export const DEFAULT_DIGEST_CACHE_MAX_HITS = 256;

export const DEFAULT_DIGEST_CACHE_MAX_AGE_MILLIS = 24 * 60 * 60_000;

const leafTable = (entity: PartitionEntity) => {
  const { table } = syncEntityRows[entity];
  return {
    table,
    rowVersion:
      "rowVersion" in table
        ? sql`cast(${table.rowVersion} as integer)`
        : sql.raw(String(STOCK_MOVEMENT_ROW_VERSION)),
  };
};

const boundsQuery = (db: ReplicaDb, entity: PartitionEntity) => {
  const { table } = leafTable(entity);
  return db
    .select({
      entityCount: count(),
      organizationId: min(table.organizationId),
      highestOrganizationId: max(table.organizationId),
    })
    .from(table)
    .get();
};

const pageQuery = (
  db: ReplicaDb,
  entity: PartitionEntity,
  organizationId: string,
  after: string | undefined,
) => {
  const { table, rowVersion } = leafTable(entity);
  return db
    .select({ entityId: table.id, version: sql<string>`(${rowVersion}) || ''` })
    .from(table)
    .where(
      and(
        eq(table.organizationId, organizationId),
        after === undefined ? undefined : gt(table.id, after),
      ),
    )
    .orderBy(asc(table.id))
    .limit(PAGE_ROWS)
    .all();
};

const entityDigest = Effect.fnUntraced(function* (
  db: ReplicaDb,
  entity: PartitionEntity,
): Effect.fn.Return<PartitionEntityDigest, EffectDrizzleQueryError> {
  const bounds = yield* boundsQuery(db, entity);
  const entityCount = bounds?.entityCount ?? 0;
  const hasher = makePartitionEntityHasher(entity, entityCount);
  if (!bounds || bounds.organizationId === null || entityCount === 0) {
    return { count: entityCount, digest: hasher.finish() };
  }
  const orderer = makePartitionLeafOrderer(hasher.push);
  if (bounds.highestOrganizationId !== bounds.organizationId) {
    const { table, rowVersion } = leafTable(entity);
    const rows = yield* db
      .select({ entityId: table.id, version: sql<string>`(${rowVersion}) || ''` })
      .from(table)
      .orderBy(asc(table.id))
      .all();
    for (const row of rows) {
      orderer.push(row.entityId, partitionLeafOf(entity, row.entityId, row.version));
    }
    orderer.finish();
    return { count: entityCount, digest: hasher.finish() };
  }
  const organizationId = bounds.organizationId;
  yield* Stream.paginate(Option.none<string>(), (after) =>
    pageQuery(db, entity, organizationId, Option.getOrUndefined(after)).pipe(
      Effect.map((rows) => {
        const last = rows.at(-1);
        return [
          rows,
          rows.length < PAGE_ROWS || last === undefined
            ? Option.none()
            : Option.some(Option.some(last.entityId)),
        ] as const;
      }),
    ),
  ).pipe(
    Stream.runForEach((row) =>
      Effect.sync(() =>
        orderer.push(row.entityId, partitionLeafOf(entity, row.entityId, row.version)),
      ),
    ),
  );
  orderer.finish();
  return { count: entityCount, digest: hasher.finish() };
});

export const partitionDigest = Effect.fn("Authority.partitionDigest")(function* (db: ReplicaDb) {
  return yield* finishPartitionDigestReport(
    yield* Effect.all(partitionEntityRecord((entity) => entityDigest(db, entity))),
  );
});

export type AuthorityDigestCacheKey = {
  readonly epoch: string;
  readonly incarnation: string;
  readonly commitSequence: number;
  readonly digestVersion: typeof PARTITION_DIGEST_VERSION;
};

export type AuthorityDigestCacheOptions = {
  readonly maxHits?: number;
  readonly maxAgeMillis?: number;
};

export type AuthorityDigestCacheStats = {
  readonly hits: number;
  readonly misses: number;
  readonly forcedRecomputations: number;
};

export type AuthorityDigestCache = {
  readonly get: (
    key: AuthorityDigestCacheKey,
  ) => Effect.Effect<PartitionDigestReport, EffectDrizzleQueryError, Digest.Digest>;
  readonly getJson: (
    key: AuthorityDigestCacheKey,
  ) => Effect.Effect<string, EffectDrizzleQueryError, Digest.Digest>;
  readonly invalidate: Effect.Effect<void>;
  readonly stats: Effect.Effect<AuthorityDigestCacheStats>;
};

type DigestCacheEntry = {
  readonly key: AuthorityDigestCacheKey;
  readonly report: PartitionDigestReport;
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

const sameCacheKey = (left: AuthorityDigestCacheKey, right: AuthorityDigestCacheKey): boolean =>
  left.epoch === right.epoch &&
  left.incarnation === right.incarnation &&
  left.commitSequence === right.commitSequence &&
  left.digestVersion === right.digestVersion;

type DigestCacheLookup =
  | { readonly _tag: "hit"; readonly entry: DigestCacheEntry }
  | { readonly _tag: "miss"; readonly previous: undefined }
  | { readonly _tag: "forced"; readonly previous: DigestCacheEntry };

const makeAuthorityDigestCacheFromRef = (
  db: ReplicaDb,
  state: Ref.Ref<DigestCacheState>,
  options?: AuthorityDigestCacheOptions,
): AuthorityDigestCache => {
  const maxHits = options?.maxHits ?? DEFAULT_DIGEST_CACHE_MAX_HITS;
  const maxAgeMillis = options?.maxAgeMillis ?? DEFAULT_DIGEST_CACHE_MAX_AGE_MILLIS;

  const resolve = Effect.fn("Authority.digestCache.resolve")(function* (
    key: AuthorityDigestCacheKey,
  ) {
    const now = yield* Clock.currentTimeMillis;
    const lookup = yield* Ref.modify(
      state,
      (current): readonly [DigestCacheLookup, DigestCacheState] => {
        const entry = current.entry;
        if (entry === undefined || !sameCacheKey(entry.key, key)) {
          return [{ _tag: "miss", previous: undefined }, current];
        }
        if (
          entry.hits >= maxHits ||
          now < entry.computedAt ||
          now - entry.computedAt >= maxAgeMillis
        ) {
          return [{ _tag: "forced", previous: entry }, current];
        }
        const nextEntry: DigestCacheEntry = { ...entry, hits: entry.hits + 1 };
        return [
          { _tag: "hit", entry: nextEntry },
          {
            entry: nextEntry,
            stats: { ...current.stats, hits: current.stats.hits + 1 },
          },
        ];
      },
    );

    if (lookup._tag === "hit") return lookup.entry;

    const report = yield* partitionDigest(db);
    const json = JSON.stringify(report);
    if (lookup._tag === "forced" && lookup.previous.report.digest !== report.digest) {
      yield* Effect.logWarning("authority.digest_cache_mismatch").pipe(
        Effect.annotateLogs({
          epoch: key.epoch,
          incarnation: key.incarnation,
          commitSequence: key.commitSequence,
          cachedDigest: lookup.previous.report.digest,
          recomputedDigest: report.digest,
        }),
      );
    }
    const nextEntry: DigestCacheEntry = {
      key,
      report,
      json,
      computedAt: now,
      hits: 0,
    };
    yield* Ref.update(state, (current) => ({
      entry: nextEntry,
      stats: {
        hits: current.stats.hits,
        misses: current.stats.misses + (lookup._tag === "miss" ? 1 : 0),
        forcedRecomputations:
          current.stats.forcedRecomputations + (lookup._tag === "forced" ? 1 : 0),
      },
    }));
    return nextEntry;
  });

  return {
    get: (key) => Effect.map(resolve(key), (entry) => entry.report),
    getJson: (key) => Effect.map(resolve(key), (entry) => entry.json),
    invalidate: Ref.update(state, (current) => ({ ...current, entry: undefined })),
    stats: Effect.map(Ref.get(state), (current) => current.stats),
  };
};

export const makeAuthorityDigestCache = Effect.fn("Authority.makeDigestCache")(function* (
  db: ReplicaDb,
  options?: AuthorityDigestCacheOptions,
) {
  const state = yield* Ref.make<DigestCacheState>(EMPTY_CACHE_STATE);
  return makeAuthorityDigestCacheFromRef(db, state, options);
});

export const makeAuthorityDigestCacheSync = (
  db: ReplicaDb,
  options?: AuthorityDigestCacheOptions,
): AuthorityDigestCache =>
  makeAuthorityDigestCacheFromRef(db, Ref.makeUnsafe<DigestCacheState>(EMPTY_CACHE_STATE), options);
