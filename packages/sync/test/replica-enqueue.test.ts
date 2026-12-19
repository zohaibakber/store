import { describe, expect, it } from "@effect/vitest";
import {
  type CatalogRowWrite,
  type EnqueueCommandRequest,
  OperationId,
  decodeCategoryId,
} from "@store/contracts";
import { replicaState } from "@store/db/replica.schema";
import * as Digest from "effect/crypto/Digest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Statement from "effect/sql/Statement";
import * as Stream from "effect/Stream";

import {
  LAST_UNIT_ORGANIZATION_ID,
  LAST_UNIT_REPLICA_A,
} from "../../contracts/test/fixtures/last-unit-invoice";
import { runReplicaTransaction } from "../src/replica/sql-client/handle";
import { makeSqliteReplicaStore } from "../src/replica/sqlite/store";
import type { ReplicaStore } from "../src/replica/store";
import { openReplicaStore } from "../src/sqlite";
import { acceptedCatalogReceipt, FIXTURE_NOW } from "./lib/pending-fixture";

type Harness = {
  readonly store: ReplicaStore["Service"];
  readonly sql: SqlClient.SqlClient;
  readonly close: Effect.Effect<void>;
};

const makeSqliteHarness = Effect.fn("enqueue.sqlite")(function* () {
  const scope = yield* Scope.make();
  const handle = yield* Scope.provide(openReplicaStore().pipe(Effect.orDie), scope);
  yield* runReplicaTransaction(handle, (tx) =>
    tx.insert(replicaState).values({
      id: "singleton",
      organizationId: LAST_UNIT_ORGANIZATION_ID,
      userId: "user-1",
      replicaId: LAST_UNIT_REPLICA_A,
      epoch: "1",
      incarnation: "local",
      appliedCommitSequence: "0",
      nextClientSequence: "1",
      localCommitVersion: 0,
    }),
  ).pipe(Effect.orDie);
  const store = yield* makeSqliteReplicaStore(handle, "sqlite-enqueue").pipe(
    Scope.provide(scope),
    Effect.provide(Digest.layerWebCrypto),
  );
  return { store, sql: handle.sql, close: Scope.close(scope, Exit.void) } satisfies Harness;
});

const harnesses: ReadonlyArray<{
  readonly name: string;
  readonly make: () => Effect.Effect<Harness>;
}> = [{ name: "SQLite", make: makeSqliteHarness }];

const categoryWrite = (index: number, name = `Category ${index}`): CatalogRowWrite => ({
  entity: "category",
  action: "upsert",
  id: decodeCategoryId(`category-${index}`),
  expectedRowVersion: null,
  row: { name, tracksPacks: false },
});

const categoryRequest = (index: number, name?: string): EnqueueCommandRequest => ({
  operationId: OperationId.make(`op-${index}`),
  occurredAt: FIXTURE_NOW + index,
  command: {
    _tag: "catalogWrite",
    payload: {
      commandId: `op-${index}`,
      deviceId: LAST_UNIT_REPLICA_A,
      occurredAt: FIXTURE_NOW + index,
      writes: [categoryWrite(index, name)],
    },
  },
});

const drainSequences = (store: ReplicaStore["Service"], count: number) =>
  Effect.gen(function* () {
    const sequences: Array<string> = [];
    for (let index = 0; index < count; index += 1) {
      const claim = yield* store.claimNextUpload({
        claimId: `claim-${index}`,
        claimedAt: 1,
        staleBefore: 0,
      });
      if (!claim.value) break;
      sequences.push(claim.value.envelope.clientSequence);
      yield* store.settleUploadClaim(
        `claim-${index}`,
        acceptedCatalogReceipt(claim.value.envelope, String(index + 1), 1),
      );
    }
    return sequences;
  });

describe.each(harnesses)("$name atomic enqueue", ({ make }) => {
  const withStore = <A, E>(
    use: (store: ReplicaStore["Service"], sql: SqlClient.SqlClient) => Effect.Effect<A, E>,
  ) =>
    Effect.acquireUseRelease(
      make(),
      (harness) => use(harness.store, harness.sql),
      (harness) => harness.close,
    );

  it.effect("allocates unique consecutive sequences for concurrent commands", () =>
    withStore((store) =>
      Effect.gen(function* () {
        const requests = Array.from({ length: 8 }, (_, index) => categoryRequest(index + 1));
        const queued = yield* Effect.forEach(requests, (request) => store.enqueueCommand(request), {
          concurrency: "unbounded",
        });
        expect(new Set(queued.map((entry) => entry.value.stamp.localCommitVersion)).size).toBe(8);
        expect(yield* drainSequences(store, 8)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
      }),
    ),
  );

  it.effect("publishes in commit order even when interrupted after SQLite commits", () =>
    withStore((store, sql) =>
      Effect.gen(function* () {
        const committed = yield* Deferred.make<void>();
        const resume = yield* Deferred.make<void>();
        const pauseAfterCommit = yield* Effect.cached(
          sql.afterCommit(
            Deferred.succeed(committed, undefined).pipe(Effect.andThen(Deferred.await(resume))),
          ),
        );
        const notices = yield* store.commits.pipe(
          Stream.take(2),
          Stream.runCollect,
          Effect.forkChild({ startImmediately: true }),
        );
        const first = yield* store.enqueueCommand(categoryRequest(1)).pipe(
          Effect.provideService(Statement.CurrentTransformer, (statement) =>
            Effect.as(pauseAfterCommit, statement),
          ),
          Effect.forkChild,
        );
        yield* Deferred.await(committed);
        const interrupt = yield* Effect.forkChild(Fiber.interrupt(first), {
          startImmediately: true,
        });
        const second = yield* store
          .claimNextUpload({ claimId: "claim", claimedAt: 1, staleBefore: 0 })
          .pipe(Effect.forkChild({ startImmediately: true }));
        const paused = yield* store.readStamp.pipe(
          Effect.ensuring(Deferred.succeed(resume, undefined)),
        );
        expect(paused.localCommitVersion).toBe(1);
        yield* Fiber.join(interrupt);
        expect(Exit.hasInterrupts(yield* Fiber.await(first))).toBe(true);
        yield* Fiber.join(second);
        expect((yield* Fiber.join(notices)).map((notice) => notice.localCommitVersion)).toEqual([
          1, 2,
        ]);
      }),
    ),
  );

  it.effect("keeps one durable command and projection when an operation repeats", () =>
    withStore((store) =>
      Effect.gen(function* () {
        const request = categoryRequest(1);
        const [first, second] = yield* Effect.all(
          [store.enqueueCommand(request), store.enqueueCommand(request)],
          { concurrency: "unbounded" },
        );
        const third = yield* store.enqueueCommand(request);
        expect(first.value.operationId).toBe("op-1");
        expect(second.value.status).toBe("pending");
        expect(third.notice).toBeUndefined();
        expect(yield* store.readPendingMarks).toHaveLength(1);
        expect(yield* drainSequences(store, 3)).toEqual(["1"]);
      }),
    ),
  );
});
