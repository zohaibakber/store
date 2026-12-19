import * as ByteSize from "effect/ByteSize";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import type { PrivateFiles } from "./private-files";
import { ReplicaWorkerFailure } from "./replica-rpc";

const SIDECAR_SUFFIXES = ["-wal", "-shm", "-journal"];

export const backupFileName = (now: DateTime.DateTime): string =>
  `tabaaq-backup-${DateTime.formatIsoDate(now)}.sqlite`;

const failure = (message: string) => new ReplicaWorkerFailure({ message });

const attempt = <A, E, R>(work: Effect.Effect<A, E, R>, message: string) =>
  Effect.mapError(work, () => failure(message));

const removeAll = Effect.fn("ReplicaRestore.removeAll")(function* (paths: ReadonlyArray<string>) {
  const fs = yield* FileSystem.FileSystem;
  yield* Effect.forEach(paths, (file) => fs.remove(file, { force: true }).pipe(Effect.ignore), {
    discard: true,
  });
});

const sidecarsOf = (file: string) => SIDECAR_SUFFIXES.map((suffix) => `${file}${suffix}`);

export const removeReplicaFile = (file: string) => removeAll([file, ...sidecarsOf(file)]);

export const replicaFileSize = Effect.fn("ReplicaRestore.fileSize")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const info = yield* fs.stat(file).pipe(
    Effect.map(Option.some),
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(Option.none()),
    ),
    Effect.mapError(() => failure("The workspace file could not be checked.")),
  );
  if (Option.isNone(info)) return Option.none<ByteSize.ByteSize>();
  if (info.value.type !== "File") return yield* failure("The workspace path is not a file.");
  return Option.some(info.value.size);
});

export const detachReplicaFile = Effect.fn("ReplicaRestore.detach")(function* (
  databasePath: string,
) {
  const wal = yield* replicaFileSize(`${databasePath}-wal`);
  if (Option.isSome(wal) && !ByteSize.isZero(wal.value)) {
    return yield* failure("The workspace did not close cleanly.");
  }
  const fs = yield* FileSystem.FileSystem;
  yield* Effect.forEach(
    sidecarsOf(databasePath),
    (file) => attempt(fs.remove(file, { force: true }), "The workspace file is still in use."),
    { discard: true },
  );
});

const RestoreIntent = Schema.Struct({
  operationId: Schema.String.check(Schema.isUUID(4)),
  databasePath: Schema.NonEmptyString,
  stagedPath: Schema.NonEmptyString,
  backupPath: Schema.NonEmptyString,
  phase: Schema.Literals(["swapping", "verifying", "committed"]),
});
export type RestoreIntent = typeof RestoreIntent.Type;

const intentJson = Schema.fromJsonString(RestoreIntent);
const decodeIntent = Schema.decodeEffect(intentJson);
const encodeIntent = Schema.encodeEffect(intentJson);
const journalPath = (databasePath: string) => `${databasePath}.restore.json`;

export const restoreIntent = (
  pathService: Path.Path,
  databasePath: string,
  operationId: string,
): RestoreIntent => ({
  operationId,
  databasePath,
  stagedPath: pathService.join(pathService.dirname(databasePath), `restore-${operationId}.sqlite`),
  backupPath: `${databasePath}.before-restore-${operationId}`,
  phase: "swapping",
});

const journalError = "The workspace restore record could not be updated.";

const writeIntent = (files: PrivateFiles["Service"], intent: RestoreIntent) =>
  attempt(
    encodeIntent(intent).pipe(
      Effect.flatMap((text) => files.replaceText(journalPath(intent.databasePath), text)),
    ),
    journalError,
  );

export const swapReplicaFile = Effect.fn("ReplicaRestore.swap")(function* (
  files: PrivateFiles["Service"],
  input: RestoreIntent,
) {
  const fs = yield* FileSystem.FileSystem;
  yield* attempt(fs.stat(input.stagedPath), "The chosen backup is no longer available.");
  yield* detachReplicaFile(input.databasePath);
  yield* writeIntent(files, input);
  yield* attempt(
    fs.rename(input.databasePath, input.backupPath),
    "The current workspace could not be set aside.",
  );
  yield* attempt(
    fs.rename(input.stagedPath, input.databasePath),
    "The backup could not be moved into place.",
  );
  yield* writeIntent(files, { ...input, phase: "verifying" });
});

export const markRestoreCommitted = Effect.fn("ReplicaRestore.commit")(function* (
  files: PrivateFiles["Service"],
  intent: RestoreIntent,
) {
  yield* writeIntent(files, { ...intent, phase: "committed" });
});

export const finishRestore = Effect.fn("ReplicaRestore.finish")(function* (
  files: PrivateFiles["Service"],
  intent: RestoreIntent,
) {
  yield* removeReplicaFile(intent.stagedPath);
  yield* attempt(files.remove(intent.backupPath), journalError);
  yield* attempt(files.remove(journalPath(intent.databasePath)), journalError);
});

const exists = (file: string) =>
  attempt(
    FileSystem.FileSystem.use((fs) => fs.exists(file)),
    "The workspace file could not be checked.",
  );

export const restorePreviousReplicaFile = Effect.fn("ReplicaRestore.putBack")(function* (
  files: PrivateFiles["Service"],
  intent: RestoreIntent,
) {
  const fs = yield* FileSystem.FileSystem;
  if (yield* exists(intent.backupPath)) {
    yield* Effect.forEach(
      sidecarsOf(intent.databasePath),
      (file) => attempt(files.remove(file), "The workspace file is still in use."),
      { discard: true },
    );
    yield* attempt(
      fs.rename(intent.backupPath, intent.databasePath),
      "The previous workspace could not be put back.",
    );
  } else if (!(yield* exists(intent.databasePath))) {
    return yield* failure("The previous workspace is missing.");
  }
  yield* finishRestore(files, intent);
});

export const reconcileRestore = Effect.fn("ReplicaRestore.reconcile")(function* (
  files: PrivateFiles["Service"],
  databasePath: string,
) {
  const invalid = "The unfinished workspace restore could not be read.";
  const record = yield* attempt(files.readText(journalPath(databasePath)), invalid);
  if (Option.isNone(record)) return Option.none<RestoreIntent>();
  const intent = yield* attempt(decodeIntent(record.value), invalid);
  const pathService = yield* Path.Path;
  const expected = restoreIntent(pathService, databasePath, intent.operationId);
  if (
    intent.databasePath !== databasePath ||
    intent.stagedPath !== expected.stagedPath ||
    intent.backupPath !== expected.backupPath
  ) {
    return yield* failure(invalid);
  }
  if (intent.phase === "committed") {
    yield* finishRestore(files, intent).pipe(Effect.ignore({ log: true }));
    return Option.none<RestoreIntent>();
  }
  if (
    intent.phase === "verifying" &&
    (yield* exists(databasePath)) &&
    (yield* exists(intent.backupPath))
  ) {
    const fs = yield* FileSystem.FileSystem;
    const live = yield* attempt(fs.stat(databasePath), invalid);
    if (live.type === "File" && !ByteSize.isZero(live.size)) return Option.some(intent);
  }
  yield* restorePreviousReplicaFile(files, intent);
  return Option.none<RestoreIntent>();
});
