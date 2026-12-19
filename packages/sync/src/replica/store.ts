import type {
  CommandReceipt,
  EnqueueCommandRequest,
  OperationId,
  OrgCommitSequence,
  RegisterReplicaResult,
  ReplicaId,
  SnapshotId,
  SnapshotManifest,
  SnapshotPartPayload,
  StaffId,
  SyncEntity,
  SyncEpoch,
  SyncPullResult,
  SyncSubscription,
  CommandStatus,
  Committed,
  ReplicaCommitNotice,
  ReplicaReadStamp,
} from "@store/contracts";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import type * as Stream from "effect/Stream";

import type { AuthorityPayload, IntegrationOutcome } from "./admission-authority";
import type { ClaimNextUploadInput, UploadClaim } from "./commands";
import type { ReplicaStoreError } from "./errors";
import type { ReplicaAnnouncement, ReplicaRegistrationOutcome } from "./registration";

export type { ReplicaRegistrationOutcome, ReplicaStoreError };

export type AppliedCursor = {
  readonly appliedThrough: OrgCommitSequence;
  readonly repairRequired: boolean;
  readonly digestVerified?: boolean;
};

export type Integrated = AppliedCursor & {
  readonly outcome: IntegrationOutcome;
};

export type IntegrateAuthorityInput = {
  readonly payload: Exclude<AuthorityPayload, { readonly _tag: "candidatePage" }>;
  readonly receipt?: { readonly claimId: string; readonly receipt: CommandReceipt };
};

type PendingRowMarkEntry = {
  readonly entity: SyncEntity;
  readonly entityId: string;
  readonly operationId: OperationId;
};

export type QueuedCommand = {
  readonly operationId: OperationId;
  readonly status: CommandStatus;
  readonly stamp: ReplicaReadStamp;
};

export type EnqueueCommandInput = EnqueueCommandRequest & {
  readonly staffId?: StaffId;
};

type ReplicaSyncCursor = ReplicaAnnouncement & {
  readonly epoch: SyncEpoch;
  readonly appliedCommitSequence: OrgCommitSequence;
  readonly replicaId: ReplicaId;
  readonly bootstrapped: boolean;
};

type SnapshotImportProgress = {
  readonly partsImported: number;
};

export type SnapshotActivation =
  | { readonly _tag: "activated" }
  | {
      readonly _tag: "needsAuthority";
      readonly afterCommitSequence: string;
      readonly throughCommitSequence: string;
    };

export class ReplicaStore extends Context.Service<
  ReplicaStore,
  {
    readonly readSyncCursor: Effect.Effect<ReplicaSyncCursor, ReplicaStoreError>;
    readonly adoptRegistration: (
      authority: RegisterReplicaResult,
      registeredAt: number,
    ) => Effect.Effect<ReplicaRegistrationOutcome, ReplicaStoreError>;
    readonly enqueueCommand: (
      request: EnqueueCommandInput,
    ) => Effect.Effect<Committed<QueuedCommand>, ReplicaStoreError>;
    readonly readCommandStatus: (
      operationId: OperationId,
    ) => Effect.Effect<CommandStatus | undefined, ReplicaStoreError>;
    readonly claimNextUpload: (
      input: ClaimNextUploadInput,
    ) => Effect.Effect<Committed<UploadClaim | undefined>, ReplicaStoreError>;
    readonly settleUploadClaim: (
      claimId: string,
      receipt: CommandReceipt,
    ) => Effect.Effect<Committed<CommandStatus | undefined>, ReplicaStoreError>;
    readonly releaseUploadClaim: (
      operationId: OperationId,
      claimId: string,
    ) => Effect.Effect<Committed<CommandStatus | undefined>, ReplicaStoreError>;
    readonly integrateAuthority: (
      input: IntegrateAuthorityInput,
    ) => Effect.Effect<Committed<Integrated>, ReplicaStoreError>;
    readonly beginSnapshotImport: (
      manifest: SnapshotManifest,
    ) => Effect.Effect<SnapshotImportProgress, ReplicaStoreError, Scope.Scope>;
    readonly importSnapshotPart: (
      manifest: SnapshotManifest,
      part: SnapshotPartPayload,
    ) => Effect.Effect<void, ReplicaStoreError>;
    readonly applyCandidateAuthority: (
      snapshotId: SnapshotId,
      page: SyncPullResult,
    ) => Effect.Effect<string, ReplicaStoreError>;
    readonly abandonSnapshot: (snapshotId: SnapshotId) => Effect.Effect<void, ReplicaStoreError>;
    readonly activateSnapshot: (
      snapshotId: SnapshotId,
    ) => Effect.Effect<Committed<SnapshotActivation>, ReplicaStoreError>;
    readonly markCoverageRepair: (
      subscription: SyncSubscription,
    ) => Effect.Effect<void, ReplicaStoreError>;
    readonly readDigestVerification: (
      subscription: SyncSubscription,
    ) => Effect.Effect<number | undefined, ReplicaStoreError>;
    readonly recordDigestVerification: (
      subscription: SyncSubscription,
      verifiedAt: number,
    ) => Effect.Effect<void, ReplicaStoreError>;
    readonly recordCaughtUp: (
      caughtUpAt: number,
    ) => Effect.Effect<Committed<void>, ReplicaStoreError>;
    readonly readPendingMarks: Effect.Effect<ReadonlyArray<PendingRowMarkEntry>, ReplicaStoreError>;
    readonly readStamp: Effect.Effect<ReplicaReadStamp, ReplicaStoreError>;
    readonly commits: Stream.Stream<ReplicaCommitNotice>;
  }
>()("@store/sync/ReplicaStore") {}
