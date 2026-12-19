import {
  compareDecimalSequence,
  OrgCommitSequence,
  SyncProtocolError,
  syncProtocolError,
  type AcquireSnapshotRequest,
  type SnapshotManifest,
} from "@store/contracts";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Stream from "effect/Stream";

import { isStorageFullFailure } from "./replica/errors";
import type { ReplicaStore, ReplicaStoreError, SnapshotActivation } from "./replica/store";
import type { SyncTransfer } from "./sync-state";
import type { SyncTransport, SyncTransportError } from "./transport";

export type SnapshotRecoveryError = SyncTransportError | SyncProtocolError | ReplicaStoreError;

const SNAPSHOT_PART_FETCH_CONCURRENCY = 12;

type SnapshotPartRef = SnapshotManifest["parts"][number];

const byPartNumber = Order.mapInput(Order.Number, (part: SnapshotPartRef) => part.partNumber);

type AuthorityGap = Extract<SnapshotActivation, { readonly _tag: "needsAuthority" }>;

const catchUpCandidate = (
  transport: SyncTransport["Service"],
  store: ReplicaStore["Service"],
  request: AcquireSnapshotRequest,
  manifest: SnapshotManifest,
  gap: AuthorityGap,
) =>
  Stream.paginate(gap.afterCommitSequence, (after) =>
    transport
      .pull({
        epoch: request.epoch,
        subscription: request.subscription,
        afterCommitSequence: OrgCommitSequence.make(after),
      })
      .pipe(
        Effect.flatMap((page) => store.applyCandidateAuthority(manifest.snapshotId, page)),
        Effect.flatMap((through) =>
          compareDecimalSequence(through, after) <= 0
            ? Effect.fail(
                syncProtocolError(
                  "SNAPSHOT_UNAVAILABLE",
                  "The authority history does not reach the replica position.",
                ),
              )
            : Effect.succeed([
                [through],
                compareDecimalSequence(through, gap.throughCommitSequence) >= 0
                  ? Option.none<string>()
                  : Option.some(through),
              ] as const),
        ),
      ),
  ).pipe(Stream.runDrain);

const activateCandidate = (
  transport: SyncTransport["Service"],
  store: ReplicaStore["Service"],
  request: AcquireSnapshotRequest,
  manifest: SnapshotManifest,
) =>
  Effect.repeat(
    store
      .activateSnapshot(manifest.snapshotId)
      .pipe(
        Effect.tap(({ value }) =>
          value._tag === "needsAuthority"
            ? catchUpCandidate(transport, store, request, manifest, value)
            : Effect.void,
        ),
      ),
    { until: ({ value }) => value._tag === "activated" },
  );

const abandonedCandidate = (message: string) =>
  syncProtocolError("SNAPSHOT_REQUIRED", `${message} A fresh snapshot will be requested.`);

const abandonOnInvalidCandidate = (
  store: ReplicaStore["Service"],
  manifest: SnapshotManifest,
  error: SnapshotRecoveryError,
): Effect.Effect<never, SnapshotRecoveryError> => {
  const abandon = store.abandonSnapshot(manifest.snapshotId).pipe(
    Effect.ignore({
      log: "Warn",
      message: "sync.snapshot_abandon_failed",
    }),
  );
  if (isStorageFullFailure(error)) return abandon.pipe(Effect.andThen(Effect.fail(error)));
  if (
    error instanceof SyncProtocolError &&
    (error.code === "SNAPSHOT_UNAVAILABLE" || error.code === "SNAPSHOT_REQUIRED")
  ) {
    return abandon.pipe(Effect.andThen(Effect.fail(abandonedCandidate(error.message))));
  }
  return Effect.fail(error);
};

const importCandidate = (
  transport: SyncTransport["Service"],
  store: ReplicaStore["Service"],
  request: AcquireSnapshotRequest,
  manifest: SnapshotManifest,
  onTransfer: (transfer: SyncTransfer) => Effect.Effect<void>,
) =>
  store.beginSnapshotImport(manifest).pipe(
    Effect.tap((progress) =>
      onTransfer({ partsDone: progress.partsImported, partsTotal: manifest.parts.length }),
    ),
    Effect.flatMap((progress) =>
      Stream.fromIterable(
        Arr.sort(
          manifest.parts.filter((part) => part.partNumber > progress.partsImported),
          byPartNumber,
        ),
      ).pipe(
        Stream.mapEffect(
          (partRef) => transport.readSnapshotPart(manifest.snapshotId, partRef.partNumber),
          { concurrency: SNAPSHOT_PART_FETCH_CONCURRENCY },
        ),
        Stream.runForEach((part) =>
          store
            .importSnapshotPart(manifest, part)
            .pipe(
              Effect.andThen(
                onTransfer({ partsDone: part.partNumber, partsTotal: manifest.parts.length }),
              ),
            ),
        ),
      ),
    ),
    Effect.andThen(activateCandidate(transport, store, request, manifest)),
  );

export const recoverRequiredSnapshot = (
  transport: SyncTransport["Service"],
  store: ReplicaStore["Service"],
  request: AcquireSnapshotRequest,
  onTransfer: (transfer: SyncTransfer) => Effect.Effect<void> = () => Effect.void,
): Effect.Effect<void, SnapshotRecoveryError> =>
  transport.acquireSnapshot(request).pipe(
    Effect.flatMap(({ manifest }) =>
      importCandidate(transport, store, request, manifest, onTransfer).pipe(
        Effect.scoped,
        Effect.catch((error: SnapshotRecoveryError) =>
          abandonOnInvalidCandidate(store, manifest, error),
        ),
      ),
    ),
    Effect.asVoid,
  );

export const isSnapshotRequired = (
  error: SnapshotRecoveryError | SyncProtocolError,
): error is SyncProtocolError =>
  error instanceof SyncProtocolError && error.code === "SNAPSHOT_REQUIRED";
