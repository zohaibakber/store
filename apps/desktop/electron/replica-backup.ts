import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";

import { ReplicaFileRefused } from "../src/host/file-refusal";
import type { BackupSaved, RestoreApplied, RestoreStaged } from "../src/host/workspace-backup";
import type { Dialogs } from "./dialogs";
import type { OpenWorkspace, OpenWorkspaces } from "./open-workspaces";
import { PrivateFiles } from "./private-files";
import { asFileRefusal } from "./replica-refusal";
import {
  backupFileName,
  finishRestore,
  markRestoreCommitted,
  restoreIntent,
  type RestoreIntent,
  removeReplicaFile,
  restorePreviousReplicaFile,
  swapReplicaFile,
} from "./replica-restore-files";

export type ReplicaBackupDialogs = Pick<Dialogs, "chooseBackupDestination" | "chooseBackupSource">;

type StagedRestores = {
  readonly stage: (workspaceToken: string, intent: RestoreIntent) => Effect.Effect<void>;
  readonly take: (workspaceToken: string) => Effect.Effect<Option.Option<RestoreIntent>>;
  readonly discard: (workspaceToken: string) => Effect.Effect<void>;
};

export type ReplicaBackup = {
  readonly backUp: (
    session: OpenWorkspace | undefined,
  ) => Effect.Effect<typeof BackupSaved.Type, ReplicaFileRefused>;
  readonly chooseRestore: (
    session: OpenWorkspace | undefined,
  ) => Effect.Effect<typeof RestoreStaged.Type, ReplicaFileRefused>;
  readonly applyRestore: (
    session: OpenWorkspace | undefined,
  ) => Effect.Effect<typeof RestoreApplied.Type, ReplicaFileRefused>;
  readonly discardRestore: (session: OpenWorkspace | undefined) => Effect.Effect<void>;
};

const RELEASE_LIMIT = "50 seconds";

export const makeStagedRestores = Effect.fn("StagedRestores.make")(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const provideFs = Effect.provideService(FileSystem.FileSystem, fileSystem);
  const staged = yield* Ref.make(HashMap.empty<string, RestoreIntent>());

  const take = (workspaceToken: string) =>
    Ref.modify(staged, (all) => [
      HashMap.get(all, workspaceToken),
      HashMap.remove(all, workspaceToken),
    ]);

  return {
    stage: (workspaceToken, intent) => Ref.update(staged, HashMap.set(workspaceToken, intent)),
    take,
    discard: (workspaceToken) =>
      Effect.flatMap(
        take(workspaceToken),
        Option.match({
          onNone: () => Effect.void,
          onSome: (intent) => removeReplicaFile(intent.stagedPath).pipe(provideFs),
        }),
      ),
  } satisfies StagedRestores;
});

export const makeReplicaBackup = Effect.fn("ReplicaBackup.make")(function* (deps: {
  readonly sessions: OpenWorkspaces;
  readonly stagedRestores: StagedRestores;
  readonly dialogs: ReplicaBackupDialogs;
}) {
  const { sessions, stagedRestores, dialogs } = deps;
  const fileSystem = yield* FileSystem.FileSystem;
  const provideFs = Effect.provideService(FileSystem.FileSystem, fileSystem);
  const files = yield* PrivateFiles;
  const pathService = yield* Path.Path;
  const crypto = yield* SecureRandom.SecureRandom;

  const resumeUnchanged = (session: OpenWorkspace, refusal: ReplicaFileRefused) =>
    sessions.reopen(session).pipe(
      Effect.matchEffect({
        onSuccess: () =>
          Effect.fail(
            new ReplicaFileRefused({
              reason: refusal.reason,
              detail: refusal.detail,
              standing: "unchanged",
            }),
          ),
        onFailure: () =>
          sessions.forget(session).pipe(
            Effect.andThen(
              Effect.fail(
                new ReplicaFileRefused({
                  reason: refusal.reason,
                  detail: refusal.detail,
                  standing: "unchanged-closed",
                }),
              ),
            ),
          ),
      }),
    );

  const backUp = Effect.fn("ReplicaBackup.backUp")(function* (
    session: OpenWorkspace,
    chooser: ReplicaBackupDialogs,
  ) {
    const now = DateTime.setZone(yield* DateTime.now, DateTime.zoneMakeLocal());
    const destination = yield* chooser.chooseBackupDestination(backupFileName(now));
    if (Option.isNone(destination)) return { _tag: "cancelled" as const };
    const written = yield* sessions.whenOpen(session, (current) =>
      current.supervisor.use((worker) =>
        worker.client.BackUp({ destinationPath: destination.value }),
      ),
    );
    return {
      _tag: "saved" as const,
      fileName: pathService.basename(destination.value),
      bytes: written.bytes,
    };
  }, Effect.mapError(asFileRefusal));

  const stageRestore = Effect.fn("ReplicaBackup.stageRestore")(function* (
    session: OpenWorkspace,
    chooser: ReplicaBackupDialogs,
  ) {
    const source = yield* chooser.chooseBackupSource;
    if (Option.isNone(source)) return { _tag: "cancelled" as const };
    yield* stagedRestores.discard(session.workspaceToken);
    const intent = restoreIntent(pathService, session.databasePath, yield* crypto.uuidV4());
    const staged = yield* sessions.whenOpen(session, (current) =>
      current.supervisor.use((worker) =>
        worker.client.StageRestore({ sourcePath: source.value, stagedPath: intent.stagedPath }),
      ),
    );
    yield* stagedRestores.stage(session.workspaceToken, intent);
    return {
      _tag: "staged" as const,
      fileName: pathService.basename(source.value),
      current: staged.current,
      backup: staged.backup,
    };
  }, Effect.mapError(asFileRefusal));

  const replaceWorkspace = Effect.fnUntraced(
    function* (session: OpenWorkspace, intent: RestoreIntent) {
      const { stagedPath } = intent;
      yield* Effect.acquireRelease(session.gate.close, () => session.gate.open);
      yield* sessions.ownership.hold(session.databasePath);
      const released = yield* session.supervisor
        .use((worker) => worker.client.ReleaseForRestore({ stagedPath }))
        .pipe(
          Effect.timeoutOrElse({
            duration: RELEASE_LIMIT,
            orElse: () => Effect.fail(new ReplicaFileRefused({ reason: "release-too-long" })),
          }),
          Effect.ensuring(sessions.closeWorkers(session)),
          Effect.result,
        );
      if (Result.isFailure(released)) {
        yield* removeReplicaFile(stagedPath);
        return yield* resumeUnchanged(session, asFileRefusal(released.failure));
      }
      const restored = yield* swapReplicaFile(files, intent).pipe(
        Effect.mapError(asFileRefusal),
        Effect.andThen(
          sessions
            .reopen(session)
            .pipe(Effect.mapError(() => new ReplicaFileRefused({ reason: "backup-not-opened" }))),
        ),
        Effect.result,
      );
      if (Result.isFailure(restored)) {
        const putBack = yield* restorePreviousReplicaFile(files, intent).pipe(Effect.result);
        if (Result.isSuccess(putBack)) return yield* resumeUnchanged(session, restored.failure);
        yield* sessions.forget(session);
        return yield* new ReplicaFileRefused({
          reason: "backup-not-opened",
          standing: "previous-saved",
          savedAs: pathService.basename(intent.backupPath),
        });
      }
      yield* markRestoreCommitted(files, intent).pipe(Effect.ignore({ log: true }));
      yield* finishRestore(files, intent).pipe(Effect.ignore({ log: true }));
      return { _tag: "restored" as const };
    },
    Effect.scoped,
    provideFs,
  );

  return {
    backUp: (session) =>
      session === undefined
        ? Effect.fail(new ReplicaFileRefused({ reason: "no-workspace" }))
        : backUp(session, dialogs),
    chooseRestore: (session) => {
      if (session === undefined)
        return Effect.fail(new ReplicaFileRefused({ reason: "no-workspace" }));
      switch (session.identity.authority) {
        case "local":
          return stageRestore(session, dialogs);
        case "remote":
          return Effect.fail(new ReplicaFileRefused({ reason: "restore-local-only" }));
      }
    },
    applyRestore: Effect.fn("ReplicaBackup.applyRestore")(function* (
      session: OpenWorkspace | undefined,
    ) {
      if (session === undefined) return yield* new ReplicaFileRefused({ reason: "no-workspace" });
      const intent = yield* stagedRestores.take(session.workspaceToken);
      if (Option.isNone(intent)) {
        return yield* new ReplicaFileRefused({ reason: "no-staged-restore" });
      }
      switch (session.identity.authority) {
        case "local":
          return yield* replaceWorkspace(session, intent.value);
        case "remote":
          return yield* new ReplicaFileRefused({ reason: "restore-local-only" });
      }
    }),
    discardRestore: (session) =>
      session === undefined ? Effect.void : stagedRestores.discard(session.workspaceToken),
  } satisfies ReplicaBackup;
});
