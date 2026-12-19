import {
  DatabaseSync,
  type SQLInputValue,
  type SQLOutputValue,
  type StatementSync,
} from "node:sqlite";

import { analyticsMigrations } from "@store/db/analytics/migrations";
import type { Query } from "drizzle-orm";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

import { SQLITE_BUSY_TIMEOUT_MILLIS, preparedStatements } from "../replica/node-statements";
import { AnalyticsFailure, analyticsFailure } from "./errors";

const PRE_MIGRATION_SCHEMA_VERSIONS = 1;
const ANALYTICS_SCHEMA_VERSION =
  PRE_MIGRATION_SCHEMA_VERSIONS + Object.keys(analyticsMigrations).length;

const PREPARED_STATEMENTS = 64;
const WAL_AUTOCHECKPOINT_PAGES = 30_000;

type AnalyticsOrm = NodeSQLiteDatabase;

type AnalyticsRow = Readonly<Record<string, SQLOutputValue>>;

export type AnalyticsDatabase = {
  readonly orm: AnalyticsOrm;
  readonly statement: (sql: string) => StatementSync;
  readonly iterate: (query: Query) => IterableIterator<AnalyticsRow>;
  readonly transaction: <A>(work: () => A) => A;
  readonly checkpoint: () => void;
  readonly close: () => void;
};

const wrap = (db: DatabaseSync): AnalyticsDatabase => {
  const { prepare, clear } = preparedStatements(db, PREPARED_STATEMENTS);
  return {
    orm: drizzle({ client: db }),
    statement: prepare,
    iterate: (query) =>
      // SAFETY: drizzle binds only strings, numbers and nulls, which node:sqlite accepts.
      prepare(query.sql).iterate(...(query.params as Array<SQLInputValue>)),
    transaction: (work) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = work();
        db.exec("COMMIT");
        return result;
      } catch (cause) {
        db.exec("ROLLBACK");
        throw cause;
      }
    },
    checkpoint: () => {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    },
    close: () => {
      clear();
      db.close();
    },
  };
};

const removeFiles = (file: string) =>
  FileSystem.FileSystem.use((fs) =>
    Effect.forEach(
      ["", "-wal", "-shm"],
      (suffix) => fs.remove(`${file}${suffix}`, { force: true }),
      { discard: true },
    ),
  ).pipe(Effect.mapError(analyticsFailure));

const UserVersionRow = Schema.Struct({ user_version: Schema.Number });
const decodeUserVersion = Schema.decodeUnknownSync(UserVersionRow);

const versionOf = (db: DatabaseSync) =>
  decodeUserVersion(db.prepare("PRAGMA user_version").get()).user_version;

const initialise = (db: DatabaseSync) => {
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const migration of Object.values(analyticsMigrations)) db.exec(migration);
    db.exec(`PRAGMA user_version = ${ANALYTICS_SCHEMA_VERSION}`);
    db.exec("COMMIT");
  } catch (cause) {
    db.exec("ROLLBACK");
    throw cause;
  }
};

const closeDatabase = (database: AnalyticsDatabase) =>
  Effect.try(() => database.close()).pipe(Effect.ignore);

const openConfigured = Effect.fnUntraced(function* (file: string) {
  const opened = yield* Effect.acquireRelease(
    Effect.try({
      try: () => {
        const raw = new DatabaseSync(file);
        return { raw, database: wrap(raw) };
      },
      catch: analyticsFailure,
    }),
    ({ database }) => closeDatabase(database),
  );
  yield* Effect.try({
    try: () => {
      opened.raw.exec(`PRAGMA busy_timeout = ${SQLITE_BUSY_TIMEOUT_MILLIS}`);
      opened.raw.exec("PRAGMA journal_mode = WAL");
      opened.raw.exec("PRAGMA synchronous = NORMAL");
      opened.raw.exec(`PRAGMA wal_autocheckpoint = ${WAL_AUTOCHECKPOINT_PAGES}`);
      opened.raw.exec("PRAGMA temp_store = MEMORY");
    },
    catch: analyticsFailure,
  });
  return opened;
});

const attempt = Effect.fnUntraced(function* <A, R>(open: Effect.Effect<A, AnalyticsFailure, R>) {
  const scope = yield* Scope.fork(yield* Effect.scope);
  return yield* open.pipe(
    Scope.provide(scope),
    Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
  );
});

const openCurrent = (file: string) =>
  attempt(
    Effect.gen(function* () {
      const { raw, database } = yield* openConfigured(file);
      const version = yield* Effect.try({ try: () => versionOf(raw), catch: analyticsFailure });
      if (version !== ANALYTICS_SCHEMA_VERSION) {
        return yield* new AnalyticsFailure({ message: "The insights store is out of date." });
      }
      return database;
    }),
  );

const openFresh = (file: string) =>
  attempt(
    Effect.gen(function* () {
      yield* removeFiles(file);
      const { raw, database } = yield* openConfigured(file);
      yield* Effect.try({ try: () => initialise(raw), catch: analyticsFailure });
      return database;
    }),
  );

export const analyticsDatabasePath = (replicaDatabasePath: string): string =>
  replicaDatabasePath.endsWith(".sqlite")
    ? `${replicaDatabasePath.slice(0, -".sqlite".length)}.analytics.sqlite`
    : `${replicaDatabasePath}.analytics.sqlite`;

export const openAnalyticsDatabase = Effect.fn("openAnalyticsDatabase")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs
    .makeDirectory(path.dirname(file), { recursive: true })
    .pipe(Effect.mapError(analyticsFailure));
  return yield* openCurrent(file).pipe(
    Effect.catch(() => openFresh(file).pipe(Effect.retry({ times: 1 }))),
  );
});
