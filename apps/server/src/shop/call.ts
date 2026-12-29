import type {
  AcquireSnapshotRequest,
  ImportCatalogRequest,
  RegisterReplicaRequest,
  SyncPullRequest,
} from "@store/contracts";
export type Call =
  | { method: "register"; request: RegisterReplicaRequest }
  | { method: "submit"; body: string }
  | { method: "receipt"; operationId: string }
  | { method: "pull"; request: SyncPullRequest }
  | { method: "acquireSnapshot"; request: AcquireSnapshotRequest }
  | { method: "readSnapshotPart"; snapshotId: string; partNumber: number }
  | { method: "liveHorizon"; replicaId: string }
  | { method: "stageImportPart"; importId: string; partNumber: number; body: string }
  | { method: "commitImport"; importId: string; request: ImportCatalogRequest }
  | { method: "importStatus"; importId: string }
  | { method: "maintain" | "digest" };
