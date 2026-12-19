/// <reference types="node" />

import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Reactivity from "effect/reactivity/Reactivity";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import type * as SqlConnection from "effect/sql/SqlConnection";
import { classifySqliteError, SqlError } from "effect/sql/SqlError";
import * as Statement from "effect/sql/Statement";
import * as Stream from "effect/Stream";

import { partitionDigest } from "../apps/server/src/authority/digest.ts";
import { makeAuthorityEngine, type Actor } from "../apps/server/src/authority/engine.ts";
import type { AuthorityFailure } from "../apps/server/src/authority/errors.ts";
import {
  LiveBroadcast,
  MaintenanceAlarm,
  OrgAuthorityFacade,
  type OrgAuthorityApi,
} from "../apps/server/src/authority/facade.ts";
import { byteLengthOf } from "../apps/server/src/authority/frames.ts";
import { migrateAuthority } from "../apps/server/src/authority/migrations.ts";
import { PULL_MAX_GROUPS, pullByteBudget } from "../apps/server/src/authority/policy.ts";
import {
  CommandReceipt,
  Money,
  OPERATIONAL_SUBSCRIPTION,
  OperationId,
  OrgCommitSequence,
  PARTITION_DIGEST_VERSION,
  RegisterReplicaResult,
  ReplicaClientSequence,
  SYNC_SCHEMA_VERSION,
  SyncEpoch,
  SyncPullResult,
  SyncSubmitCommandResult,
  decodeBatchId,
  decodeCategoryId,
  decodeInvoiceId,
  decodeInvoiceItemId,
  decodeOrganizationId,
  decodeProductId,
  decodeReplicaId,
  type SyncCommand,
  type SyncCommandEnvelope,
  type SyncPullRequest,
  type SyncSubmitCommandRequest,
} from "../packages/contracts/src/index.ts";
import { canonicalPayloadHash } from "../packages/contracts/src/sync/operation-hash.ts";
import { replicaState } from "../packages/db/src/replica/schema.ts";
import { SyncEngine } from "../packages/sync/src/engine.ts";
import { makeReplicaDb, type ReplicaDb } from "../packages/sync/src/replica/sql-client/drizzle.ts";
import { openReplicaStoreFromClient } from "../packages/sync/src/replica/sql-client/handle.ts";
import { makeSqliteReplicaStore } from "../packages/sync/src/replica/sqlite/store.ts";
import { ReplicaStore } from "../packages/sync/src/replica/store.ts";
import { SyncStateRef } from "../packages/sync/src/sync-state.ts";
import { SyncTransport } from "../packages/sync/src/transport.ts";

type SqlCounts = {
  readonly statements: number;
  readonly reads: number;
  readonly writes: number;
  readonly txControl: number;
};

const ZERO_SQL_COUNTS: SqlCounts = {
  statements: 0,
  reads: 0,
  writes: 0,
  txControl: 0,
};

type CountingSqlHandle = {
  readonly client: SqlClient.SqlClient;
  readonly read: Effect.Effect<SqlCounts>;
  readonly reset: Effect.Effect<void>;
};

const classifySql = (sqlText: string): "txControl" | "read" | "write" => {
  const trimmed = sqlText.trimStart().toUpperCase();
  if (
    trimmed.startsWith("BEGIN") ||
    trimmed.startsWith("COMMIT") ||
    trimmed.startsWith("ROLLBACK") ||
    trimmed.startsWith("SAVEPOINT") ||
    trimmed.startsWith("RELEASE")
  ) {
    return "txControl";
  }
  if (
    trimmed.startsWith("SELECT") ||
    trimmed.startsWith("WITH") ||
    trimmed.startsWith("PRAGMA") ||
    trimmed.startsWith("EXPLAIN")
  ) {
    return "read";
  }
  return "write";
};

const toSqlParams = (params: ReadonlyArray<unknown>): Array<SQLInputValue> =>
  params.map((value) => {
    if (
      value === null ||
      Predicate.isString(value) ||
      Predicate.isNumber(value) ||
      Predicate.isBigInt(value) ||
      Predicate.isUint8Array(value)
    ) {
      return value;
    }
    if (Predicate.isBoolean(value)) return value ? 1 : 0;
    return value === undefined ? null : JSON.stringify(value);
  });

const makeCountingSqliteClient = Effect.fn("SyncBudgets.makeCountingSqliteClient")(function* () {
  const db = yield* Effect.acquireRelease(
    Effect.sync(() => new DatabaseSync(":memory:")),
    (database) => Effect.sync(() => database.close()),
  );
  const counter = yield* Ref.make<SqlCounts>(ZERO_SQL_COUNTS);
  const preparedCache = new Map<string, StatementSync>();

  const record = (sqlText: string) =>
    Ref.update(counter, (current) => {
      const kind = classifySql(sqlText);
      if (kind === "txControl") {
        return { ...current, txControl: current.txControl + 1 };
      }
      return {
        ...current,
        statements: current.statements + 1,
        reads: current.reads + (kind === "read" ? 1 : 0),
        writes: current.writes + (kind === "write" ? 1 : 0),
      };
    });

  const prepare = (sqlText: string, useCache: boolean) =>
    Effect.try({
      try: () => {
        if (!useCache) return db.prepare(sqlText);
        const existing = preparedCache.get(sqlText);
        if (existing !== undefined) return existing;
        const created = db.prepare(sqlText);
        preparedCache.set(sqlText, created);
        return created;
      },
      catch: (cause) =>
        new SqlError({
          reason: classifySqliteError(cause, {
            message: "Failed to prepare SQLite statement",
            operation: "prepare",
          }),
        }),
    });

  const runWithStatement = <A>(
    sqlText: string,
    params: ReadonlyArray<unknown>,
    useCache: boolean,
    execute: (stmt: StatementSync, bound: Array<SQLInputValue>) => A,
  ): Effect.Effect<A, SqlError> =>
    Effect.andThen(
      record(sqlText),
      Effect.flatMap(prepare(sqlText, useCache), (stmt) =>
        Effect.try({
          try: () => execute(stmt, toSqlParams(params)),
          catch: (cause) =>
            new SqlError({
              reason: classifySqliteError(cause, {
                message: "Failed to execute SQLite statement",
                operation: "execute",
              }),
            }),
        }),
      ),
    );

  const runRows = (
    sqlText: string,
    params: ReadonlyArray<unknown>,
    useCache: boolean,
  ): Effect.Effect<ReadonlyArray<SqlConnection.Row>, SqlError> =>
    runWithStatement(sqlText, params, useCache, (stmt, bound) => {
      // SAFETY: `setReturnArrays(false)` is the default on `StatementSync`, so `stmt.all(...)` returns plain row objects.
      return stmt.all(...bound) as ReadonlyArray<SqlConnection.Row>;
    });

  const runValues = (
    sqlText: string,
    params: ReadonlyArray<unknown>,
    useCache: boolean,
  ): Effect.Effect<ReadonlyArray<ReadonlyArray<unknown>>, SqlError> =>
    runWithStatement(sqlText, params, useCache, (stmt, bound) => {
      stmt.setReturnArrays(true);
      try {
        const rows: unknown = stmt.all(...bound);
        // SAFETY: `stmt.setReturnArrays(true)` instructs `node:sqlite` to return each row as an array of column values.
        return rows as ReadonlyArray<ReadonlyArray<unknown>>;
      } finally {
        stmt.setReturnArrays(false);
      }
    });

  const runRaw = (sqlText: string, params: ReadonlyArray<unknown>) =>
    runWithStatement(sqlText, params, true, (stmt, bound) => {
      if (stmt.columns().length > 0) return stmt.all(...bound);
      const result = stmt.run(...bound);
      return {
        changes: result.changes,
        lastInsertRowid: result.lastInsertRowid,
      };
    });

  const connection: SqlConnection.Connection = {
    execute: (sqlText, params, transformRows) => {
      const eff = runRows(sqlText, params, true);
      return transformRows ? Effect.map(eff, transformRows) : eff;
    },
    executeRaw: (sqlText, params) => runRaw(sqlText, params),
    executeValues: (sqlText, params) => runValues(sqlText, params, true),
    executeValuesUnprepared: (sqlText, params) => runValues(sqlText, params, false),
    executeUnprepared: (sqlText, params, transformRows) => {
      const eff = runRows(sqlText, params ?? [], false);
      return transformRows ? Effect.map(eff, transformRows) : eff;
    },
    executeStream: () => Stream.die("executeStream not implemented in budget harness"),
  };

  const acquirers = SqlClient.makeSqliteAcquirers({
    connection: Effect.succeed(connection),
    semaphore: yield* Semaphore.make(1),
    isTransaction: () => db.isTransaction,
  });

  const client = yield* SqlClient.make({
    driver: "sqlite-node",
    ...acquirers,
    compiler: Statement.makeCompilerSqlite(),
    releaseSavepoint: (name) => `RELEASE SAVEPOINT ${name}`,
    beginTransaction: "BEGIN IMMEDIATE",
    spanAttributes: [["db.system.name", "sqlite"]],
  }).pipe(Effect.provide(Reactivity.layer));

  return {
    client,
    read: Ref.get(counter),
    reset: Ref.set(counter, ZERO_SQL_COUNTS),
  } satisfies CountingSqlHandle;
});

type WireCounts = {
  readonly requests: number;
  readonly pullPages: number;
  readonly digestRequests: number;
  readonly submitRequests: number;
  readonly txBytes: number;
  readonly rxBytes: number;
};

const ZERO_WIRE_COUNTS: WireCounts = {
  requests: 0,
  pullPages: 0,
  digestRequests: 0,
  submitRequests: 0,
  txBytes: 0,
  rxBytes: 0,
};

const decodeRegisterResult = Schema.decodeUnknownEffect(RegisterReplicaResult);
const decodePullResult = Schema.decodeUnknownEffect(Schema.fromJsonString(SyncPullResult));
const decodeSubmitResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(SyncSubmitCommandResult),
);
const decodeReceipt = Schema.decodeUnknownEffect(Schema.fromJsonString(CommandReceipt));

const protocolFailureOf = (error: AuthorityFailure) =>
  error._tag === "SyncProtocolError" ? Effect.fail(error) : Effect.die(error);

const makeMeteredTransport = Effect.fn("SyncBudgets.makeMeteredTransport")(function* (
  api: OrgAuthorityApi,
  actor: Actor,
) {
  const counts = yield* Ref.make<WireCounts>(ZERO_WIRE_COUNTS);

  const transport = SyncTransport.of({
    registerReplica: (request) =>
      Effect.gen(function* () {
        const tx = byteLengthOf(JSON.stringify(request));
        const reply = yield* api.register(actor, request).pipe(Effect.catch(protocolFailureOf));
        const rx = byteLengthOf(JSON.stringify(reply));
        yield* Ref.update(counts, (current) => ({
          ...current,
          requests: current.requests + 1,
          txBytes: current.txBytes + tx,
          rxBytes: current.rxBytes + rx,
        }));
        return yield* decodeRegisterResult(reply).pipe(Effect.orDie);
      }),

    submitCommand: (request) =>
      Effect.gen(function* () {
        const bodyText = JSON.stringify(request);
        const tx = byteLengthOf(bodyText);
        const responseJson = yield* api
          .submit(actor, bodyText)
          .pipe(Effect.catch(protocolFailureOf));
        const rx = byteLengthOf(responseJson);
        yield* Ref.update(counts, (current) => ({
          ...current,
          requests: current.requests + 1,
          submitRequests: current.submitRequests + 1,
          txBytes: current.txBytes + tx,
          rxBytes: current.rxBytes + rx,
        }));
        return yield* decodeSubmitResult(responseJson).pipe(Effect.orDie);
      }),

    getReceipt: (operationId) =>
      Effect.gen(function* () {
        const tx = byteLengthOf(operationId);
        const json = yield* api.receipt(actor, operationId).pipe(Effect.catch(protocolFailureOf));
        const rx = json === null ? 0 : byteLengthOf(json);
        yield* Ref.update(counts, (current) => ({
          ...current,
          requests: current.requests + 1,
          txBytes: current.txBytes + tx,
          rxBytes: current.rxBytes + rx,
        }));
        return json === null ? undefined : yield* decodeReceipt(json).pipe(Effect.orDie);
      }),

    pull: (request) =>
      Effect.gen(function* () {
        const tx = byteLengthOf(JSON.stringify(request));
        const responseJson = yield* api.pull(actor, request).pipe(Effect.catch(protocolFailureOf));
        const rx = byteLengthOf(responseJson);
        yield* Ref.update(counts, (current) => ({
          ...current,
          requests: current.requests + 1,
          pullPages: current.pullPages + 1,
          digestRequests: current.digestRequests + (request.digestVersion !== undefined ? 1 : 0),
          txBytes: current.txBytes + tx,
          rxBytes: current.rxBytes + rx,
        }));
        return yield* decodePullResult(responseJson).pipe(Effect.orDie);
      }),

    acquireSnapshot: () => Effect.die("Snapshot acquisition not used in delta budget scenarios"),
    readSnapshotPart: () => Effect.die("Snapshot part read not used in delta budget scenarios"),
  });

  return {
    layer: Layer.succeed(SyncTransport, transport),
    read: Ref.get(counts),
    reset: Ref.set(counts, ZERO_WIRE_COUNTS),
  };
});

const ORG_ID = decodeOrganizationId("org-sync-budgets");
const USER_ID = "user-budget-1";
const WRITER_REPLICA_ID = decodeReplicaId("replica-writer");
const READER_REPLICA_ID = decodeReplicaId("replica-reader");
const EPOCH = SyncEpoch.make("1");
const BASE_TIME = 1_700_000_000_000;
const CATEGORY_ID = decodeCategoryId("cat-general");
const PRODUCT_ID = decodeProductId("prod-amoxicillin");
const BATCH_ID = decodeBatchId("batch-001");

const ACTOR: Actor = {
  organizationId: ORG_ID,
  userId: USER_ID,
};

const SequentialCrypto = Layer.sync(SecureRandom.SecureRandom, () => {
  let counter = 0;
  return SecureRandom.make((size) => {
    counter += 1;
    const bytes = new Uint8Array(size);
    new DataView(bytes.buffer).setUint32(0, counter);
    return bytes;
  });
});

const catalogSeedCommand = (): SyncCommand => ({
  _tag: "catalogWrite",
  payload: {
    commandId: OperationId.make("op-seed-catalog"),
    deviceId: WRITER_REPLICA_ID,
    occurredAt: BASE_TIME,
    writes: [
      {
        entity: "category",
        action: "upsert",
        id: CATEGORY_ID,
        expectedRowVersion: null,
        row: {
          name: "General",
          tracksPacks: true,
        },
      },
      {
        entity: "product",
        action: "upsert",
        id: PRODUCT_ID,
        expectedRowVersion: null,
        row: {
          name: "Amoxicillin 500mg",
          categoryId: CATEGORY_ID,
          aisle: "A-1",
          composition: "Amoxicillin",
          strength: "500mg",
          unitsPerPack: 10,
          purchasePrice: Money.make(500),
          retailPrice: Money.make(1000),
          unitPrice: Money.make(100),
          visible: true,
        },
      },
      {
        entity: "batch",
        action: "upsert",
        id: BATCH_ID,
        expectedRowVersion: null,
        movementId: "move-seed-batch",
        note: null,
        row: {
          productId: PRODUCT_ID,
          batchNumber: "B-2026-01",
          expiresAt: BASE_TIME + 365 * 86_400_000,
          packQuantity: 200,
          unitQuantity: 500,
        },
      },
    ],
  },
});

const invoiceCommand = (
  index: number,
  deviceId: typeof WRITER_REPLICA_ID = WRITER_REPLICA_ID,
): SyncCommand => {
  const padded = String(index).padStart(4, "0");
  return {
    _tag: "issueInvoice",
    payload: {
      commandId: OperationId.make(`op-inv-${padded}`),
      deviceId,
      occurredAt: BASE_TIME + index * 1_000,
      invoiceId: decodeInvoiceId(`inv-${padded}`),
      invoiceNumber: index,
      input: {
        customerName: `Customer ${padded}`,
        items: [
          {
            productId: PRODUCT_ID,
            batchId: BATCH_ID,
            quantity: 1,
            quantityType: "unit",
            salePrice: 100,
          },
        ],
      },
      allocations: [
        {
          invoiceItemId: decodeInvoiceItemId(`item-${padded}-1`),
          saleMovementId: `move-${padded}-1`,
          openPackMovementId: null,
          productId: PRODUCT_ID,
          batchId: BATCH_ID,
          quantity: 1,
          quantityType: "unit",
          salePrice: Money.make(100),
          packsOpened: 0,
        },
      ],
    },
  };
};

const envelopeFor = Effect.fn("SyncBudgets.envelopeFor")(function* (
  replicaId: typeof WRITER_REPLICA_ID,
  clientSequence: number,
  command: SyncCommand,
) {
  return {
    organizationId: ORG_ID,
    epoch: EPOCH,
    replicaId,
    clientSequence: ReplicaClientSequence.make(String(clientSequence)),
    operationId: OperationId.make(command.payload.commandId),
    payloadHash: yield* canonicalPayloadHash(command),
    command,
  } satisfies SyncCommandEnvelope;
});

const openMeteredAuthority = Effect.fn("SyncBudgets.openMeteredAuthority")(function* () {
  const sql = yield* makeCountingSqliteClient();
  const crypto = yield* SecureRandom.SecureRandom;
  const digest = yield* Digest.Digest;
  const context = yield* Layer.build(
    OrgAuthorityFacade.layer.pipe(
      Layer.provide([
        Layer.succeed(SqlClient.SqlClient, sql.client),
        Layer.succeed(MaintenanceAlarm, {
          scheduleAt: () => Effect.void,
          scheduleBy: () => Effect.void,
        }),
        Layer.succeed(LiveBroadcast, {
          publish: () => Effect.void,
        }),
        Layer.succeed(SecureRandom.SecureRandom, crypto),
        Layer.succeed(Digest.Digest, digest),
      ]),
    ),
  );
  const api = Context.get(context, OrgAuthorityFacade);
  return { api, sql };
});

const openMeteredReplica = Effect.fn("SyncBudgets.openMeteredReplica")(function* (
  api: OrgAuthorityApi,
  replicaId: typeof WRITER_REPLICA_ID,
  incarnation: string,
) {
  const sql = yield* makeCountingSqliteClient();
  const handle = yield* openReplicaStoreFromClient(sql.client).pipe(Effect.orDie);
  yield* handle.db
    .insert(replicaState)
    .values({
      id: "singleton",
      organizationId: ORG_ID,
      userId: USER_ID,
      replicaId,
      epoch: EPOCH,
      incarnation,
      appliedCommitSequence: "0",
      nextClientSequence: "1",
      localCommitVersion: 0,
      caughtUpAt: BASE_TIME,
    })
    .pipe(Effect.orDie);
  const store = yield* makeSqliteReplicaStore(handle, `budget-${replicaId}`);
  const transport = yield* makeMeteredTransport(api, ACTOR);
  const crypto = yield* SecureRandom.SecureRandom;
  const engineContext = yield* Layer.build(
    SyncEngine.layer().pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(ReplicaStore, store),
          transport.layer,
          Layer.succeed(SecureRandom.SecureRandom, crypto),
          Layer.fresh(SyncStateRef.layer),
        ),
      ),
    ),
  );
  const engine = Context.get(engineContext, SyncEngine);
  return { sql, handle, store, transport, engine };
});

const commitDirect = Effect.fn("SyncBudgets.commitDirect")(function* (
  api: OrgAuthorityApi,
  replicaId: typeof WRITER_REPLICA_ID,
  clientSequence: number,
  afterCommitSequence: number,
  command: SyncCommand,
) {
  const envelope = yield* envelopeFor(replicaId, clientSequence, command);
  const request: SyncSubmitCommandRequest = {
    ...envelope,
    afterCommitSequence: OrgCommitSequence.make(String(afterCommitSequence)),
  };
  const json = yield* api
    .submit(ACTOR, JSON.stringify(request))
    .pipe(Effect.catch(protocolFailureOf));
  return yield* decodeSubmitResult(json).pipe(Effect.orDie);
});

const seedAuthorityWithCatalog = Effect.fn("SyncBudgets.seedAuthorityWithCatalog")(function* (
  api: OrgAuthorityApi,
) {
  const reg = yield* api
    .register(ACTOR, { replicaId: WRITER_REPLICA_ID, schemaVersion: SYNC_SCHEMA_VERSION })
    .pipe(Effect.catch(protocolFailureOf));
  yield* api
    .register(ACTOR, { replicaId: READER_REPLICA_ID, schemaVersion: SYNC_SCHEMA_VERSION })
    .pipe(Effect.catch(protocolFailureOf));
  const seedReceipt = yield* commitDirect(api, WRITER_REPLICA_ID, 1, 0, catalogSeedCommand());
  if (seedReceipt.decision !== "accepted") {
    return yield* Effect.die(`Catalog seed rejected: ${JSON.stringify(seedReceipt.result)}`);
  }
  return { incarnation: reg.incarnation };
});

const bootstrapReaderAtCommit1 = Effect.fn("SyncBudgets.bootstrapReaderAtCommit1")(function* (
  api: OrgAuthorityApi,
  incarnation: string,
) {
  const reader = yield* openMeteredReplica(api, READER_REPLICA_ID, incarnation);
  yield* reader.engine.ensureRegistered;
  const pageJson = yield* api
    .pull(ACTOR, {
      epoch: EPOCH,
      subscription: OPERATIONAL_SUBSCRIPTION,
      afterCommitSequence: OrgCommitSequence.make("0"),
      digestVersion: PARTITION_DIGEST_VERSION,
    })
    .pipe(Effect.catch(protocolFailureOf));
  const page = yield* decodePullResult(pageJson).pipe(Effect.orDie);
  yield* reader.store.integrateAuthority({ payload: { _tag: "pullPage", page } });
  yield* reader.store.recordDigestVerification(
    OPERATIONAL_SUBSCRIPTION,
    yield* Clock.currentTimeMillis,
  );
  return reader;
});

type IdlePullResult = {
  readonly requests: number;
  readonly pullPages: number;
  readonly digestRequests: number;
  readonly txBytes: number;
  readonly rxBytes: number;
  readonly authoritySqlStatements: number;
  readonly authoritySqlReads: number;
  readonly authoritySqlWrites: number;
  readonly replicaSqlStatements: number;
  readonly replicaSqlReads: number;
  readonly replicaSqlWrites: number;
};

const runIdlePullScenario = Effect.fn("SyncBudgets.idlePull")(function* () {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const authority = yield* openMeteredAuthority();
      const { incarnation } = yield* seedAuthorityWithCatalog(authority.api);
      const reader = yield* bootstrapReaderAtCommit1(authority.api, incarnation);

      yield* authority.sql.reset;
      yield* reader.sql.reset;
      yield* reader.transport.reset;

      const outcome = yield* reader.engine.catchUp;
      if (outcome !== "unchanged") {
        return yield* Effect.die(`Expected idle pull to be unchanged, got ${outcome}`);
      }

      const authSql = yield* authority.sql.read;
      const repSql = yield* reader.sql.read;
      const wire = yield* reader.transport.read;

      return {
        requests: wire.requests,
        pullPages: wire.pullPages,
        digestRequests: wire.digestRequests,
        txBytes: wire.txBytes,
        rxBytes: wire.rxBytes,
        authoritySqlStatements: authSql.statements,
        authoritySqlReads: authSql.reads,
        authoritySqlWrites: authSql.writes,
        replicaSqlStatements: repSql.statements,
        replicaSqlReads: repSql.reads,
        replicaSqlWrites: repSql.writes,
      } satisfies IdlePullResult;
    }),
  );
});

type CatchUpResult = {
  readonly groups: number;
  readonly requests: number;
  readonly pullPages: number;
  readonly digestRequests: number;
  readonly txBytes: number;
  readonly rxBytes: number;
  readonly authoritySqlStatements: number;
  readonly authoritySqlReads: number;
  readonly authoritySqlWrites: number;
  readonly replicaSqlStatements: number;
  readonly replicaSqlReads: number;
  readonly replicaSqlWrites: number;
  readonly replicaSqlTxControl: number;
};

const runCatchUpScenario = Effect.fn("SyncBudgets.catchUp")(function* (groupCount: number) {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const authority = yield* openMeteredAuthority();
      const { incarnation } = yield* seedAuthorityWithCatalog(authority.api);
      const reader = yield* bootstrapReaderAtCommit1(authority.api, incarnation);

      for (let i = 1; i <= groupCount; i += 1) {
        const receipt = yield* commitDirect(
          authority.api,
          WRITER_REPLICA_ID,
          1 + i,
          i,
          invoiceCommand(i),
        );
        if (receipt.decision !== "accepted") {
          return yield* Effect.die(
            `Invoice ${i} rejected during setup: ${JSON.stringify(receipt.result)}`,
          );
        }
      }

      yield* authority.sql.reset;
      yield* reader.sql.reset;
      yield* reader.transport.reset;

      const outcome = yield* reader.engine.catchUp;
      if (outcome !== "advanced") {
        return yield* Effect.die(`Expected catchUp(${groupCount}) to advance, got ${outcome}`);
      }
      const cursor = yield* reader.store.readSyncCursor;
      const expectedHorizon = String(1 + groupCount);
      if (cursor.appliedCommitSequence !== expectedHorizon) {
        return yield* Effect.die(
          `Expected cursor at ${expectedHorizon}, got ${cursor.appliedCommitSequence}`,
        );
      }

      const authSql = yield* authority.sql.read;
      const repSql = yield* reader.sql.read;
      const wire = yield* reader.transport.read;

      return {
        groups: groupCount,
        requests: wire.requests,
        pullPages: wire.pullPages,
        digestRequests: wire.digestRequests,
        txBytes: wire.txBytes,
        rxBytes: wire.rxBytes,
        authoritySqlStatements: authSql.statements,
        authoritySqlReads: authSql.reads,
        authoritySqlWrites: authSql.writes,
        replicaSqlStatements: repSql.statements,
        replicaSqlReads: repSql.reads,
        replicaSqlWrites: repSql.writes,
        replicaSqlTxControl: repSql.txControl,
      } satisfies CatchUpResult;
    }),
  );
});

type SubmitSingleInvoiceResult = {
  readonly requests: number;
  readonly txBytes: number;
  readonly rxBytes: number;
  readonly authoritySqlStatements: number;
  readonly authoritySqlReads: number;
  readonly authoritySqlWrites: number;
  readonly replicaSqlStatements: number;
  readonly replicaSqlReads: number;
  readonly replicaSqlWrites: number;
};

const runSubmitSingleInvoiceScenario = Effect.fn("SyncBudgets.submitSingleInvoice")(function* () {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const authority = yield* openMeteredAuthority();
      const { incarnation } = yield* seedAuthorityWithCatalog(authority.api);
      const reader = yield* bootstrapReaderAtCommit1(authority.api, incarnation);

      const cmd = invoiceCommand(1, READER_REPLICA_ID);
      yield* reader.store.enqueueCommand({
        operationId: OperationId.make(cmd.payload.commandId),
        command: cmd,
        occurredAt: cmd.payload.occurredAt,
      });

      yield* authority.sql.reset;
      yield* reader.sql.reset;
      yield* reader.transport.reset;

      const uploaded = yield* reader.engine.drainUploads;
      if (uploaded !== 1) {
        return yield* Effect.die(`Expected 1 uploaded invoice, got ${uploaded}`);
      }

      const authSql = yield* authority.sql.read;
      const repSql = yield* reader.sql.read;
      const wire = yield* reader.transport.read;

      return {
        requests: wire.requests,
        txBytes: wire.txBytes,
        rxBytes: wire.rxBytes,
        authoritySqlStatements: authSql.statements,
        authoritySqlReads: authSql.reads,
        authoritySqlWrites: authSql.writes,
        replicaSqlStatements: repSql.statements,
        replicaSqlReads: repSql.reads,
        replicaSqlWrites: repSql.writes,
      } satisfies SubmitSingleInvoiceResult;
    }),
  );
});

type MultiReplicaDigestResult = {
  readonly replicaCount: number;
  readonly committedInvoices: number;
  readonly requests: number;
  readonly txBytes: number;
  readonly rxBytes: number;
  readonly cachedAuthoritySqlStatements: number;
  readonly cachedAuthoritySqlReads: number;
  readonly cachedAuthoritySqlWrites: number;
  readonly digestCacheHits: number;
  readonly digestCacheMisses: number;
  readonly digestCacheForcedRecomputations: number;
  readonly uncachedAuthoritySqlStatements: number;
  readonly uncachedAuthoritySqlReads: number;
  readonly sqlStatementSavings: number;
  readonly sqlStatementReductionRatio: number;
  readonly allDigestsMatchUncached: boolean;
};

const runMultiReplicaDigestScenario = Effect.fn("SyncBudgets.multiReplicaDigest")(function* (
  replicaCount: number,
  committedInvoices: number,
) {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const sql = yield* makeCountingSqliteClient();
      yield* migrateAuthority(sql.client).pipe(Effect.orDie);
      const db: ReplicaDb = yield* makeReplicaDb(sql.client);
      const cachedEngine = makeAuthorityEngine(sql.client, db);
      const uncachedEngine = makeAuthorityEngine(sql.client, db, {
        digestCache: { maxHits: 0 },
      });

      yield* cachedEngine.register(
        ACTOR,
        { replicaId: WRITER_REPLICA_ID, schemaVersion: SYNC_SCHEMA_VERSION },
        BASE_TIME,
        "incarnation-digest-bench",
      );

      const seedEnv = yield* envelopeFor(WRITER_REPLICA_ID, 1, catalogSeedCommand());
      yield* cachedEngine.submit(
        ACTOR,
        JSON.stringify({ ...seedEnv, afterCommitSequence: OrgCommitSequence.make("0") }),
        BASE_TIME,
        pullByteBudget,
      );
      for (let i = 1; i <= committedInvoices; i += 1) {
        const env = yield* envelopeFor(WRITER_REPLICA_ID, 1 + i, invoiceCommand(i));
        yield* cachedEngine.submit(
          ACTOR,
          JSON.stringify({ ...env, afterCommitSequence: OrgCommitSequence.make(String(i)) }),
          BASE_TIME + i * 1_000,
          pullByteBudget,
        );
      }

      const headSequence = OrgCommitSequence.make(String(1 + committedInvoices));
      const expectedDigest = (yield* partitionDigest(db)).digest;

      const pullRequest: SyncPullRequest = {
        epoch: EPOCH,
        subscription: OPERATIONAL_SUBSCRIPTION,
        afterCommitSequence: headSequence,
        digestVersion: PARTITION_DIGEST_VERSION,
      };
      const enginePullArg = {
        epoch: pullRequest.epoch,
        subscription: pullRequest.subscription,
        afterCommitSequence: pullRequest.afterCommitSequence,
        maxGroups: PULL_MAX_GROUPS,
        byteBudget: pullByteBudget(undefined),
        digestVersion: PARTITION_DIGEST_VERSION,
      };
      const pullRequestBytes = byteLengthOf(JSON.stringify(pullRequest));

      yield* sql.reset;
      let txBytes = 0;
      let rxBytes = 0;
      let allDigestsMatchUncached = true;
      for (let r = 0; r < replicaCount; r += 1) {
        txBytes += pullRequestBytes;
        const pageJson = yield* cachedEngine.pull(ACTOR, enginePullArg);
        rxBytes += byteLengthOf(pageJson);
        const decoded = yield* decodePullResult(pageJson).pipe(Effect.orDie);
        if (decoded.digest?.digest !== expectedDigest) {
          allDigestsMatchUncached = false;
        }
      }
      const cachedSql = yield* sql.read;
      const cacheStats = yield* cachedEngine.digestCache.stats;

      yield* sql.reset;
      for (let r = 0; r < replicaCount; r += 1) {
        yield* uncachedEngine.pull(ACTOR, enginePullArg);
      }
      const uncachedSql = yield* sql.read;

      const sqlStatementSavings = uncachedSql.statements - cachedSql.statements;
      const sqlStatementReductionRatio =
        cachedSql.statements === 0
          ? 0
          : Number((uncachedSql.statements / cachedSql.statements).toFixed(2));

      return {
        replicaCount,
        committedInvoices,
        requests: replicaCount,
        txBytes,
        rxBytes,
        cachedAuthoritySqlStatements: cachedSql.statements,
        cachedAuthoritySqlReads: cachedSql.reads,
        cachedAuthoritySqlWrites: cachedSql.writes,
        digestCacheHits: cacheStats.hits,
        digestCacheMisses: cacheStats.misses,
        digestCacheForcedRecomputations: cacheStats.forcedRecomputations,
        uncachedAuthoritySqlStatements: uncachedSql.statements,
        uncachedAuthoritySqlReads: uncachedSql.reads,
        sqlStatementSavings,
        sqlStatementReductionRatio,
        allDigestsMatchUncached,
      } satisfies MultiReplicaDigestResult;
    }),
  );
});

type BudgetCheck = {
  readonly scenario: string;
  readonly metric: string;
  readonly actual: number;
  readonly ceiling: number;
  readonly comparator: "<=" | "===";
  readonly passed: boolean;
};

const checkMax = (
  scenario: string,
  metric: string,
  actual: number,
  ceiling: number,
): BudgetCheck => ({
  scenario,
  metric,
  actual,
  ceiling,
  comparator: "<=",
  passed: actual <= ceiling,
});

const checkExact = (
  scenario: string,
  metric: string,
  actual: number,
  ceiling: number,
): BudgetCheck => ({
  scenario,
  metric,
  actual,
  ceiling,
  comparator: "===",
  passed: actual === ceiling,
});

type BudgetReport = {
  readonly schemaVersion: 1;
  readonly scenarios: {
    readonly idle_pull_caught_up: IdlePullResult;
    readonly catchup_1_group: CatchUpResult;
    readonly catchup_100_groups: CatchUpResult;
    readonly catchup_500_groups: CatchUpResult;
    readonly submit_single_invoice: SubmitSingleInvoiceResult;
    readonly multi_replica_digest_100: MultiReplicaDigestResult;
  };
  readonly checks: ReadonlyArray<BudgetCheck>;
  readonly passed: boolean;
};

const evaluateBudgets = (scenarios: BudgetReport["scenarios"]): ReadonlyArray<BudgetCheck> => [
  checkMax("idle_pull_caught_up", "requests", scenarios.idle_pull_caught_up.requests, 1),
  checkExact(
    "idle_pull_caught_up",
    "digestRequests",
    scenarios.idle_pull_caught_up.digestRequests,
    0,
  ),
  checkMax("idle_pull_caught_up", "txBytes", scenarios.idle_pull_caught_up.txBytes, 128),
  checkMax("idle_pull_caught_up", "rxBytes", scenarios.idle_pull_caught_up.rxBytes, 320),
  checkMax(
    "idle_pull_caught_up",
    "authoritySqlStatements",
    scenarios.idle_pull_caught_up.authoritySqlStatements,
    3,
  ),
  checkMax(
    "idle_pull_caught_up",
    "replicaSqlStatements",
    scenarios.idle_pull_caught_up.replicaSqlStatements,
    12,
  ),

  checkMax("catchup_1_group", "pullPages", scenarios.catchup_1_group.pullPages, 1),
  checkMax("catchup_1_group", "txBytes", scenarios.catchup_1_group.txBytes, 128),
  checkMax("catchup_1_group", "rxBytes", scenarios.catchup_1_group.rxBytes, 3_072),
  checkMax(
    "catchup_1_group",
    "authoritySqlStatements",
    scenarios.catchup_1_group.authoritySqlStatements,
    4,
  ),
  checkMax(
    "catchup_1_group",
    "replicaSqlStatements",
    scenarios.catchup_1_group.replicaSqlStatements,
    24,
  ),

  checkMax("catchup_100_groups", "pullPages", scenarios.catchup_100_groups.pullPages, 1),
  checkMax("catchup_100_groups", "txBytes", scenarios.catchup_100_groups.txBytes, 128),
  checkMax("catchup_100_groups", "rxBytes", scenarios.catchup_100_groups.rxBytes, 220_000),
  checkMax(
    "catchup_100_groups",
    "authoritySqlStatements",
    scenarios.catchup_100_groups.authoritySqlStatements,
    4,
  ),
  checkMax(
    "catchup_100_groups",
    "replicaSqlStatements",
    scenarios.catchup_100_groups.replicaSqlStatements,
    450,
  ),

  checkMax("catchup_500_groups", "pullPages", scenarios.catchup_500_groups.pullPages, 2),
  checkMax("catchup_500_groups", "txBytes", scenarios.catchup_500_groups.txBytes, 256),
  checkMax("catchup_500_groups", "rxBytes", scenarios.catchup_500_groups.rxBytes, 1_050_000),
  checkMax(
    "catchup_500_groups",
    "authoritySqlStatements",
    scenarios.catchup_500_groups.authoritySqlStatements,
    8,
  ),
  checkMax(
    "catchup_500_groups",
    "replicaSqlStatements",
    scenarios.catchup_500_groups.replicaSqlStatements,
    2_200,
  ),

  checkExact("submit_single_invoice", "requests", scenarios.submit_single_invoice.requests, 1),
  checkMax("submit_single_invoice", "txBytes", scenarios.submit_single_invoice.txBytes, 1_024),
  checkMax("submit_single_invoice", "rxBytes", scenarios.submit_single_invoice.rxBytes, 3_072),
  checkMax(
    "submit_single_invoice",
    "authoritySqlStatements",
    scenarios.submit_single_invoice.authoritySqlStatements,
    22,
  ),
  checkMax(
    "submit_single_invoice",
    "replicaSqlStatements",
    scenarios.submit_single_invoice.replicaSqlStatements,
    60,
  ),

  checkExact(
    "multi_replica_digest_100",
    "digestCacheMisses",
    scenarios.multi_replica_digest_100.digestCacheMisses,
    1,
  ),
  checkExact(
    "multi_replica_digest_100",
    "digestCacheHits",
    scenarios.multi_replica_digest_100.digestCacheHits,
    99,
  ),
  checkMax(
    "multi_replica_digest_100",
    "cachedAuthoritySqlStatements",
    scenarios.multi_replica_digest_100.cachedAuthoritySqlStatements,
    220,
  ),
];

const formatTable = (report: BudgetReport): string => {
  const lines: Array<string> = [
    "Sync Deterministic SQL-Count & Wire-Byte Budgets",
    "================================================",
    "",
  ];
  for (const check of report.checks) {
    const status = check.passed ? "PASS" : "FAIL";
    lines.push(
      `[${status}] ${check.scenario}.${check.metric}: ${check.actual} ${check.comparator} ${check.ceiling}`,
    );
  }
  const m3 = report.scenarios.multi_replica_digest_100;
  lines.push(
    "",
    `M3 Digest Cache (100 replicas, ${m3.committedInvoices} invoices):`,
    `  cached SQL:   ${m3.cachedAuthoritySqlStatements} statements (${m3.digestCacheMisses} miss, ${m3.digestCacheHits} hits)`,
    `  uncached SQL: ${m3.uncachedAuthoritySqlStatements} statements`,
    `  savings:      ${m3.sqlStatementSavings} statements (${m3.sqlStatementReductionRatio}x reduction)`,
    `  all match:    ${m3.allDigestsMatchUncached}`,
  );
  return lines.join("\n");
};

const args = new Set(process.argv.slice(2));
const jsonOutput = args.has("--json");
const enforce = args.has("--enforce");

const main = Effect.gen(function* () {
  const idle_pull_caught_up = yield* runIdlePullScenario();
  const catchup_1_group = yield* runCatchUpScenario(1);
  const catchup_100_groups = yield* runCatchUpScenario(100);
  const catchup_500_groups = yield* runCatchUpScenario(500);
  const submit_single_invoice = yield* runSubmitSingleInvoiceScenario();
  const multi_replica_digest_100 = yield* runMultiReplicaDigestScenario(100, 100);

  if (!multi_replica_digest_100.allDigestsMatchUncached) {
    return yield* Effect.die("Cached authority digest diverged from uncached partitionDigest!");
  }

  const scenarios = {
    idle_pull_caught_up,
    catchup_1_group,
    catchup_100_groups,
    catchup_500_groups,
    submit_single_invoice,
    multi_replica_digest_100,
  };
  const checks = evaluateBudgets(scenarios);
  const passed = checks.every((check) => check.passed);
  const report: BudgetReport = {
    schemaVersion: 1,
    scenarios,
    checks,
    passed,
  };

  yield* Effect.sync(() => {
    if (jsonOutput) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatTable(report)}\n`);
    }
  });

  if (enforce && !passed) {
    process.exitCode = 1;
  }
}).pipe(Effect.provide(Layer.mergeAll(SequentialCrypto, Digest.layerWebCrypto)));

NodeRuntime.runMain(main);
