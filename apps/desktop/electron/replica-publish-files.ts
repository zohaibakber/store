import { ImportId, OrganizationId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { PrivateFiles } from "./private-files";
import { detachReplicaFile, replicaFileSize } from "./replica-restore-files";
import { ReplicaWorkerFailure } from "./replica-rpc";

const MARKER_SUFFIX = ".publishing";

const ARCHIVE_INFIX = ".published-";

const ARCHIVE_NAME = /\.published-(\d{1,16})$/u;

const ARCHIVE_RETENTION_MILLIS = 30 * 24 * 60 * 60_000;

export const PublishMarker = Schema.Struct({
  organizationId: OrganizationId,
  importId: ImportId,
  startedAt: Schema.Number,
});
export type PublishMarker = typeof PublishMarker.Type;

const PublishMarkerJson = Schema.fromJsonString(PublishMarker);
const decodeMarker = Schema.decodeEffect(PublishMarkerJson);
const encodeMarker = Schema.encodeEffect(PublishMarkerJson);

const markerPath = (databasePath: string) => `${databasePath}${MARKER_SUFFIX}`;

const failure = (message: string) => new ReplicaWorkerFailure({ message });

export const replicaFileExists = (databasePath: string) =>
  Effect.map(replicaFileSize(databasePath), Option.isSome);

export type PublishMarkers = {
  readonly read: Effect.Effect<Option.Option<PublishMarker>, ReplicaWorkerFailure>;
  readonly write: (marker: PublishMarker) => Effect.Effect<void, ReplicaWorkerFailure>;
  readonly remove: Effect.Effect<void, ReplicaWorkerFailure>;
};

export const publishMarkers = (
  files: PrivateFiles["Service"],
  databasePath: string,
): PublishMarkers => {
  const file = markerPath(databasePath);
  return {
    read: files.readText(file).pipe(
      Effect.map(Option.map(decodeMarker)),
      Effect.flatMap(Effect.transposeOption),
      Effect.mapError(() => failure("This device could not read the previous move record.")),
    ),
    write: Effect.fn("ReplicaPublish.writeMarker")(
      (marker: PublishMarker) =>
        Effect.flatMap(encodeMarker(marker), (text) => files.replaceText(file, text)),
      Effect.mapError(() => failure("This device could not record the move. Nothing was moved.")),
    ),
    remove: files
      .remove(file)
      .pipe(Effect.mapError(() => failure("This device could not clear the move record."))),
  };
};

const archivedReplicaPath = (databasePath: string, now: number): string =>
  `${databasePath}${ARCHIVE_INFIX}${now}`;

export const archiveReplicaFile = Effect.fn("ReplicaPublish.archive")(function* (input: {
  readonly databasePath: string;
  readonly now: number;
}) {
  if (!(yield* replicaFileExists(input.databasePath))) return;
  yield* detachReplicaFile(input.databasePath);
  const fs = yield* FileSystem.FileSystem;
  yield* fs
    .rename(input.databasePath, archivedReplicaPath(input.databasePath, input.now))
    .pipe(Effect.mapError(() => failure("This device's copy could not be set aside.")));
});

export const isExpiredReplicaArchive = (name: string, now: number): boolean => {
  const archivedAt = ARCHIVE_NAME.exec(name)?.[1];
  return archivedAt !== undefined && now - Number(archivedAt) > ARCHIVE_RETENTION_MILLIS;
};
