import { EventEmitter } from "node:events";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodePath from "@effect/platform-node/NodePath";
import { describe, expect, it } from "@effect/vitest";
import { sqliteReplicaFileName } from "@store/client-db";
import {
  decodeOrganizationId,
  decodeReplicaId,
  decodeUserId,
  LOCAL_ORGANIZATION_ID,
  LOCAL_USER_ID,
} from "@store/contracts";
import { WorkspaceToken, type ReplicaPortsMessage } from "@store/contracts/replica";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as RpcTest from "effect/rpc/RpcTest";
import * as Stream from "effect/Stream";
import type { MessageChannelMain, MessagePortMain } from "electron";

import { PrivateFiles } from "../../electron/private-files";
import { makeRendererPorts } from "../../electron/renderer-ports";
import { LOCAL_REPLICA_KEY } from "../../electron/replica-admission";
import { makeReplicaHost } from "../../electron/replica-host";
import { restoreIntent } from "../../electron/replica-restore-files";
import {
  ReplicaReaderRpcs,
  ReplicaWorkerFailure,
  ReplicaWorkerRpcs,
} from "../../electron/replica-rpc";
import type { SpawnReplicaReader, SpawnReplicaWorker } from "../../electron/replica-supervisor";

const PlatformLayer = PrivateFiles.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, NodeCrypto.layer)),
);

const setupHost = (
  options: {
    readonly stamp?: (
      spawnIndex: number,
    ) => Effect.Effect<
      { readonly generationId: string; readonly localCommitVersion: number },
      ReplicaWorkerFailure
    >;
    readonly onResume?: Effect.Effect<void>;
  } = {},
) =>
  Effect.gen(function* () {
    const spawns = yield* Ref.make(0);
    const readerHandlers = ReplicaReaderRpcs.toLayer({
      Engine: () => Effect.succeed("sqlite" as const),
      AttachRenderer: () => Effect.void,
      SummarizeSubset: () => Effect.die("unused"),
    });
    const spawnReader: SpawnReplicaReader = () =>
      Effect.gen(function* () {
        const lost = yield* Deferred.make<void>();
        const client = yield* RpcTest.makeClient(ReplicaReaderRpcs).pipe(
          Effect.provide(readerHandlers),
        );
        return {
          client,
          lost: Deferred.await(lost),
          terminate: Deferred.succeed(lost, undefined).pipe(Effect.asVoid),
        };
      });
    const spawnWorker: SpawnReplicaWorker = () =>
      Effect.gen(function* () {
        const index = yield* Ref.getAndUpdate(spawns, (count) => count + 1);
        const lost = yield* Deferred.make<void>();
        const handlers = ReplicaWorkerRpcs.toLayer({
          Engine: () => Effect.succeed("sqlite" as const),
          AttachRenderer: () => Effect.void,
          Stamp: () =>
            options.stamp?.(index) ??
            Effect.succeed({ generationId: "1", localCommitVersion: index }),
          Resume: () => options.onResume ?? Effect.void,
          SetForeground: () => Effect.void,
          BackUp: () => Effect.die("unused"),
          StageRestore: () => Effect.die("unused"),
          ReleaseForRestore: () => Effect.die("unused"),
          PublishSummary: () => Effect.die("unused"),
          PublishStage: () => Stream.die("unused"),
          PublishCommit: () => Effect.die("unused"),
          PublishStatus: () => Effect.die("unused"),
          Commits: () => Stream.never,
          SyncHealth: () => Stream.never,
          SetAccessToken: () => Effect.void,
        });
        const client = yield* RpcTest.makeClient(ReplicaWorkerRpcs).pipe(Effect.provide(handlers));
        return {
          client,
          lost: Deferred.await(lost),
          terminate: Deferred.succeed(lost, undefined).pipe(Effect.asVoid),
        };
      });
    const fs = yield* FileSystem.FileSystem;
    const pathService = yield* Path.Path;
    const userDataPath = yield* fs.makeTempDirectoryScoped({ prefix: "store-replica-test-" });
    const localDatabasePath = pathService.join(
      userDataPath,
      "replicas",
      sqliteReplicaFileName(LOCAL_REPLICA_KEY),
    );
    const host = yield* makeReplicaHost({
      userDataPath,
      workerPath: "/tmp/replica-worker.js",
      apiBaseUrl: "https://api.tabaaq.local",
      accessTokens: {
        liveAccessToken: () => Effect.succeed(Redacted.make("access-1")),
        accessTokens: Stream.never,
      },
      dialogs: {
        chooseBackupDestination: () => Effect.succeed(Option.none()),
        chooseBackupSource: Effect.succeed(Option.none()),
      },
      publishProgress: () => Effect.void,
      sessions: { spawnWorker, spawnReader },
    });
    const sender = (id: number) => ({
      id,
      isDestroyed: () => false,
      on: () => undefined,
      removeListener: () => undefined,
    });
    const open = (id: number) =>
      host.open(sender(id), {
        authority: "remote",
        organizationId: decodeOrganizationId("org-1"),
        userId: decodeUserId("user-1"),
        replicaId: decodeReplicaId("device-1"),
      });
    const openLocal = (id: number) =>
      host.open(sender(id), {
        authority: "local",
        organizationId: LOCAL_ORGANIZATION_ID,
        userId: LOCAL_USER_ID,
        replicaId: decodeReplicaId("device-local"),
      });
    return { fs, pathService, host, open, openLocal, localDatabasePath, spawns };
  }).pipe(Effect.provide(PlatformLayer));

class FakePortMain extends EventEmitter implements MessagePortMain {
  readonly #onClose: () => void;
  #closed = false;

  constructor(onClose: () => void) {
    super();
    this.#onClose = onClose;
  }

  start(): void {}

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#onClose();
    this.emit("close");
  }

  postMessage(): void {}
}

describe("replica host", () => {
  it.effect("rejects replica commands from a different renderer", () =>
    Effect.gen(function* () {
      const { host, open } = yield* setupHost();
      const { workspaceToken } = yield* open(7);
      expect(yield* Effect.flip(host.retryRecovery(9, workspaceToken))).toMatchObject({
        message: "Rejected replica recovery retry from a different renderer.",
      });
      expect(yield* Effect.flip(host.close(9, workspaceToken))).toMatchObject({
        message: "Rejected replica close from a different renderer.",
      });
      expect(
        yield* Effect.flip(host.retryRecovery(7, "00000000-0000-4000-8000-000000000000")),
      ).toMatchObject({ message: "Unknown replica workspace." });
    }),
  );

  it.effect("forwards resume to open workspaces", () =>
    Effect.gen(function* () {
      const resumed = yield* Ref.make(0);
      const { host, open } = yield* setupHost({
        onResume: Ref.update(resumed, (count) => count + 1),
      });
      yield* open(7);
      yield* host.resume;
      expect(yield* Ref.get(resumed)).toBe(1);
    }),
  );

  it.effect("reconciles an unfinished swapping restore before opening local workspace", () =>
    Effect.gen(function* () {
      const { fs, pathService, openLocal, localDatabasePath } = yield* setupHost();
      const intent = restoreIntent(
        pathService,
        localDatabasePath,
        "11111111-1111-4111-8111-111111111111",
      );
      yield* fs.makeDirectory(pathService.dirname(localDatabasePath), { recursive: true });
      yield* fs.writeFileString(intent.backupPath, "previous-db");
      yield* fs.writeFileString(intent.stagedPath, "staged-db");
      yield* fs.writeFileString(`${localDatabasePath}.restore.json`, JSON.stringify(intent));

      expect(yield* openLocal(7)).toMatchObject({ engine: "sqlite" });
      expect(yield* fs.readFileString(localDatabasePath)).toBe("previous-db");
      expect(yield* fs.exists(intent.backupPath)).toBe(false);
      expect(yield* fs.exists(intent.stagedPath)).toBe(false);
      expect(yield* fs.exists(`${localDatabasePath}.restore.json`)).toBe(false);
    }),
  );

  it.effect("clears a verifying restore journal after local workspace opens and verifies", () =>
    Effect.gen(function* () {
      const { fs, pathService, openLocal, localDatabasePath } = yield* setupHost();
      const intent = {
        ...restoreIntent(pathService, localDatabasePath, "22222222-2222-4222-8222-222222222222"),
        phase: "verifying" as const,
      };
      yield* fs.makeDirectory(pathService.dirname(localDatabasePath), { recursive: true });
      yield* fs.writeFileString(localDatabasePath, "restored-db");
      yield* fs.writeFileString(intent.backupPath, "previous-db");
      yield* fs.writeFileString(`${localDatabasePath}.restore.json`, JSON.stringify(intent));

      expect(yield* openLocal(7)).toMatchObject({ engine: "sqlite" });
      expect(yield* fs.readFileString(localDatabasePath)).toBe("restored-db");
      expect(yield* fs.exists(intent.backupPath)).toBe(false);
      expect(yield* fs.exists(`${localDatabasePath}.restore.json`)).toBe(false);
    }),
  );

  it.effect("rolls back a verifying restore when verification fails on startup", () =>
    Effect.gen(function* () {
      const { fs, pathService, openLocal, localDatabasePath, spawns } = yield* setupHost({
        stamp: (index) =>
          index === 0
            ? Effect.fail(new ReplicaWorkerFailure({ message: "corrupt restored db" }))
            : Effect.succeed({ generationId: "1", localCommitVersion: 1 }),
      });
      const intent = {
        ...restoreIntent(pathService, localDatabasePath, "33333333-3333-4333-8333-333333333333"),
        phase: "verifying" as const,
      };
      yield* fs.makeDirectory(pathService.dirname(localDatabasePath), { recursive: true });
      yield* fs.writeFileString(localDatabasePath, "broken-restored-db");
      yield* fs.writeFileString(intent.backupPath, "previous-db");
      yield* fs.writeFileString(`${localDatabasePath}.restore.json`, JSON.stringify(intent));

      expect(yield* openLocal(7)).toMatchObject({ engine: "sqlite" });
      expect(yield* Ref.get(spawns)).toBe(2);
      expect(yield* fs.readFileString(localDatabasePath)).toBe("previous-db");
      expect(yield* fs.exists(intent.backupPath)).toBe(false);
      expect(yield* fs.exists(`${localDatabasePath}.restore.json`)).toBe(false);
    }),
  );

  it.effect("rejects a restore journal with mismatched paths without touching files", () =>
    Effect.gen(function* () {
      const { fs, pathService, openLocal, localDatabasePath } = yield* setupHost();
      const unrelated = pathService.join(pathService.dirname(localDatabasePath), "keep-me.txt");
      const intent = {
        ...restoreIntent(pathService, localDatabasePath, "44444444-4444-4444-8444-444444444444"),
        backupPath: unrelated,
      };
      yield* fs.makeDirectory(pathService.dirname(localDatabasePath), { recursive: true });
      yield* fs.writeFileString(localDatabasePath, "current-db");
      yield* fs.writeFileString(unrelated, "untouched");
      yield* fs.writeFileString(`${localDatabasePath}.restore.json`, JSON.stringify(intent));

      expect(yield* Effect.flip(openLocal(7))).toMatchObject({
        message: "The unfinished workspace restore could not be read.",
      });
      expect(yield* fs.readFileString(localDatabasePath)).toBe("current-db");
      expect(yield* fs.readFileString(unrelated)).toBe("untouched");
    }),
  );

  it.effect("rotates only insights ports when analytics crashes without closing core ports", () =>
    Effect.gen(function* () {
      const posted: Array<ReplicaPortsMessage> = [];
      const firstInsights = yield* Deferred.make<void>();
      const secondInsights = yield* Deferred.make<void>();
      const firstAnalyticsCrash = yield* Deferred.make<void>();
      const closedPorts = new Set<MessagePortMain>();
      const coreChannelPorts: Array<MessagePortMain> = [];
      const analyticsAttachments = yield* Ref.make(0);

      const makeChannel = (): MessageChannelMain => {
        const port1 = new FakePortMain(() => {
          closedPorts.add(port1);
        });
        const port2 = new FakePortMain(() => {
          closedPorts.add(port2);
        });
        return { port1, port2 };
      };

      const ports = yield* makeRendererPorts({
        target: {
          isDestroyed: () => false,
          postMessage: (_channel, message, transfer) => {
            posted.push(message);
            if (message.roles[0] === "reads") {
              coreChannelPorts.push(...transfer);
            }
            if (message.roles[0] === "insights" && message.generation === 1) {
              Deferred.doneUnsafe(firstInsights, Exit.void);
            }
            if (message.roles[0] === "insights" && message.generation === 2) {
              Deferred.doneUnsafe(secondInsights, Exit.void);
            }
          },
        },
        workspaceToken: WorkspaceToken.make("ws-1"),
        channel: makeChannel,
        attachInsights: () =>
          Effect.gen(function* () {
            const count = yield* Ref.updateAndGet(analyticsAttachments, (n) => n + 1);
            return count === 1 ? Deferred.await(firstAnalyticsCrash) : Effect.never;
          }),
      });

      yield* ports.workerUp("writer", () => Effect.void);
      yield* ports.workerUp("reader", () => Effect.void);
      yield* Deferred.await(firstInsights);
      yield* Deferred.succeed(firstAnalyticsCrash, undefined);
      yield* Deferred.await(secondInsights);

      expect(posted.map((entry) => ({ roles: entry.roles, generation: entry.generation }))).toEqual(
        [
          { roles: ["reads", "store"], generation: 1 },
          { roles: ["insights"], generation: 1 },
          { roles: ["insights"], generation: 2 },
        ],
      );
      expect(coreChannelPorts).toHaveLength(2);
      expect(coreChannelPorts.every((port) => !closedPorts.has(port))).toBe(true);
    }),
  );
});
