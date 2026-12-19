import type { ReplicaCommitNotice } from "@store/client-db";
import type { InventoryStamp } from "@store/client-db/node-analytics";
import * as Arr from "effect/Array";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";
import * as TxHashMap from "effect/TxHashMap";
import * as TxRef from "effect/TxRef";

const MAX_TRACKED_KEYS = 8_192;
const COVERAGE_TIMEOUT = Duration.seconds(10);

export const RELEVANT_ENTITIES = [
  "product",
  "batch",
  "invoice",
  "invoiceItem",
  "category",
  "purchaseOrder",
  "purchaseOrderItem",
] as const;

const RELEVANT: ReadonlySet<string> = new Set(RELEVANT_ENTITIES);

type ChangeWindow =
  | { readonly kind: "keys"; readonly keys: ReadonlySet<string> }
  | { readonly kind: "reset" };

export type ChangeFeed = {
  readonly since: (from: InventoryStamp, through: InventoryStamp) => Effect.Effect<ChangeWindow>;
};

export type ChangeJournal = {
  readonly record: (notice: ReplicaCommitNotice) => Effect.Effect<void>;
  readonly track: <A, E, R>(
    use: (feed: ChangeFeed) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>;
};

type JournalState = {
  readonly generation: string | undefined;
  readonly head: number;
  readonly coverageFloor: number;
};

const RESET: ChangeWindow = { kind: "reset" };

const byVersionAscending: Order.Order<readonly [string, number]> = Order.mapInput(
  Order.Number,
  ([, version]) => version,
);

const keyEntity = (key: string) => key.slice(0, Math.max(0, key.indexOf(":")));

const invalidates = (notice: ReplicaCommitNotice): boolean =>
  notice.fullInvalidation === true ||
  notice.overflowedEntities?.some((entity) => RELEVANT.has(entity)) === true;

const covers = (current: JournalState, from: InventoryStamp, through: InventoryStamp): boolean =>
  current.generation !== undefined &&
  (current.generation !== from.generation || current.head >= through.version);

const pruneAtOrBelow = (entries: TxHashMap.TxHashMap<string, number>, floor: number) =>
  TxHashMap.filter(entries, (version) => version > floor).pipe(Effect.asVoid);

const evictOverflow = Effect.fnUntraced(function* (
  entries: TxHashMap.TxHashMap<string, number>,
  floor: number,
  maxTrackedKeys: number,
) {
  const count = yield* TxHashMap.size(entries);
  if (count <= maxTrackedKeys) return floor;
  const sorted = Arr.sort(yield* TxHashMap.entries(entries), byVersionAscending);
  const highestEvicted = sorted[count - maxTrackedKeys - 1]?.[1] ?? floor;
  const coverageFloor = Math.max(floor, highestEvicted);
  yield* pruneAtOrBelow(entries, coverageFloor);
  return coverageFloor;
});

const recordRelevantKeys = Effect.fnUntraced(function* (
  entries: TxHashMap.TxHashMap<string, number>,
  notice: ReplicaCommitNotice,
  floor: number,
  maxTrackedKeys: number,
) {
  if (notice.localCommitVersion <= floor) return floor;
  const updates = notice.touchedKeys
    .filter((key) => RELEVANT.has(keyEntity(key)))
    .map((key) => [key, notice.localCommitVersion] as const);
  if (updates.length > 0) yield* TxHashMap.setMany(entries, updates);
  return yield* evictOverflow(entries, floor, maxTrackedKeys);
});

const applyNotice = Effect.fnUntraced(function* (
  current: JournalState,
  entries: TxHashMap.TxHashMap<string, number>,
  notice: ReplicaCommitNotice,
  maxTrackedKeys: number,
) {
  const version = notice.localCommitVersion;
  if (current.generation !== notice.generationId) {
    yield* TxHashMap.clear(entries);
    if (invalidates(notice)) {
      return { generation: notice.generationId, head: version, coverageFloor: version };
    }
    const coverageFloor = yield* recordRelevantKeys(
      entries,
      notice,
      Math.max(0, version - 1),
      maxTrackedKeys,
    );
    return { generation: notice.generationId, head: version, coverageFloor };
  }
  if (version < current.head) {
    if (version <= current.coverageFloor) return current;
    const coverageFloor = Math.max(current.coverageFloor, version);
    yield* pruneAtOrBelow(entries, coverageFloor);
    return { ...current, coverageFloor };
  }
  if (invalidates(notice)) {
    yield* TxHashMap.clear(entries);
    return { generation: current.generation, head: version, coverageFloor: version };
  }
  const gapFloor =
    version > current.head + 1
      ? Math.max(current.coverageFloor, version - 1)
      : current.coverageFloor;
  if (gapFloor > current.coverageFloor) yield* pruneAtOrBelow(entries, gapFloor);
  const coverageFloor = yield* recordRelevantKeys(entries, notice, gapFloor, maxTrackedKeys);
  return { generation: current.generation, head: version, coverageFloor };
});

const readWindow = Effect.fnUntraced(function* (
  current: JournalState,
  entries: TxHashMap.TxHashMap<string, number>,
  from: InventoryStamp,
) {
  if (current.generation !== from.generation || from.version < current.coverageFloor) {
    return RESET;
  }
  const all = yield* TxHashMap.entries(entries);
  const keys = new Set<string>();
  for (const [key, version] of all) {
    if (version > from.version) keys.add(key);
  }
  return { kind: "keys", keys } satisfies ChangeWindow;
});

export const makeChangeJournal = (
  maxTrackedKeys = MAX_TRACKED_KEYS,
): Effect.Effect<ChangeJournal> =>
  Effect.gen(function* () {
    const entries = yield* TxHashMap.empty<string, number>();
    const state = yield* TxRef.make<JournalState>({
      generation: undefined,
      head: 0,
      coverageFloor: Number.POSITIVE_INFINITY,
    });

    const since = Effect.fn("AnalyticsChanges.since")(
      function* (from: InventoryStamp, through: InventoryStamp): Effect.fn.Return<ChangeWindow> {
        if (through.generation !== from.generation) return RESET;
        if (through.version <= from.version) return { kind: "keys", keys: new Set<string>() };
        return yield* Effect.tx(
          Effect.gen(function* () {
            const current = yield* TxRef.get(state);
            if (!covers(current, from, through)) return yield* Effect.txRetry;
            return yield* readWindow(current, entries, from);
          }),
        );
      },
      Effect.timeoutOrElse({
        duration: COVERAGE_TIMEOUT,
        orElse: () => Effect.succeed(RESET),
      }),
    );

    const record = Effect.fn("AnalyticsChanges.record")(function* (notice: ReplicaCommitNotice) {
      yield* Effect.tx(
        Effect.gen(function* () {
          const current = yield* TxRef.get(state);
          const next = yield* applyNotice(current, entries, notice, maxTrackedKeys);
          yield* TxRef.set(state, next);
        }),
      );
    });

    const feed: ChangeFeed = { since };

    return {
      record,
      track: (use) => use(feed),
    } satisfies ChangeJournal;
  });
