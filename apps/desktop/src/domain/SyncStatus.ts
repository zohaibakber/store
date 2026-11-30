import {
  Alert02Icon,
  AlertCircleIcon,
  DatabaseRestoreIcon,
  DownloadCircle01Icon,
} from "@hugeicons/core-free-icons";
import {
  EMPTY_SYNC_ACTIVITY,
  rejectedCommandLabel,
  syncStatusFromOutbox,
  syncStatusWithHealth,
  type InventorySyncActivity,
  type InventorySyncStatus,
} from "@store/client-db";
import type {
  ReplicaSyncActivity,
  ReplicaUnavailableReason,
  SyncHealth,
} from "@store/contracts/replica";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { replicaUnavailableCopy, STORAGE_FAILED, STORAGE_FULL } from "@/inventory/errors";

export const syncStatusOf = (input: {
  readonly unavailable: Option.Option<ReplicaUnavailableReason>;
  readonly snapshot: Option.Option<ReplicaSyncActivity>;
  readonly failed: boolean;
  readonly full: boolean;
  readonly health: SyncHealth;
}): InventorySyncStatus => {
  if (Option.isSome(input.unavailable)) {
    return {
      _tag: "unavailable",
      reason: input.unavailable.value,
      message: replicaUnavailableCopy(input.unavailable.value),
    };
  }
  if (input.full) return { _tag: "storageError", message: STORAGE_FULL };
  if (input.failed) return { _tag: "storageError", message: STORAGE_FAILED };
  const statuses = Option.match(input.snapshot, {
    onNone: () => [],
    onSome: (read) => read.statuses,
  });
  return syncStatusWithHealth(syncStatusFromOutbox(statuses), input.health);
};

export const syncActivityOf = (
  snapshot: Option.Option<ReplicaSyncActivity>,
): InventorySyncActivity =>
  Option.match(snapshot, {
    onNone: () => EMPTY_SYNC_ACTIVITY,
    onSome: (read) => read.activity,
  });

export const isHalted = (status: InventorySyncStatus): boolean => {
  switch (status._tag) {
    case "storageError":
    case "updateRequired":
    case "recoveryRequired":
    case "unavailable":
      return true;
    case "savedLocally":
    case "pendingConfirmation":
    case "caughtUp":
    case "rejected":
      return false;
  }
};

export const isRetryable = (status: InventorySyncStatus): boolean => {
  switch (status._tag) {
    case "recoveryRequired":
    case "storageError":
      return true;
    case "unavailable":
      return status.reason === "exhausted";
    case "rejected":
    case "updateRequired":
    case "savedLocally":
    case "pendingConfirmation":
    case "caughtUp":
      return false;
  }
};

export const syncStatusLabel = (status: InventorySyncStatus): string => {
  switch (status._tag) {
    case "savedLocally":
      return "Saved locally";
    case "pendingConfirmation":
      return "Pending confirmation";
    case "caughtUp":
      return "Caught up";
    case "updateRequired":
      return `Update required. ${status.message}`;
    case "rejected":
    case "storageError":
    case "recoveryRequired":
    case "unavailable":
      return status.message;
  }
};

const rejectionLabel = (activity: InventorySyncActivity): string | undefined => {
  const latest = activity.rejected[0];
  if (Predicate.isUndefined(latest)) return undefined;
  const { title, detail } = rejectedCommandLabel(latest);
  const others = activity.rejectedCount - 1;
  const reason = `${title}. ${detail}`;
  return others > 0 ? `${reason} ${others} more not saved.` : reason;
};

export const syncIssueLabel = (
  status: InventorySyncStatus,
  activity: InventorySyncActivity,
): string =>
  status._tag === "rejected"
    ? (rejectionLabel(activity) ?? syncStatusLabel(status))
    : syncStatusLabel(status);

export const rejectionKey = (activity: InventorySyncActivity): string =>
  activity.rejected[0]?.operationId ?? `unnamed:${activity.rejectedCount}`;

export const syncAttention = (status: InventorySyncStatus) => {
  switch (status._tag) {
    case "rejected":
      return { icon: Alert02Icon, tone: "text-destructive-foreground" };
    case "storageError":
      return { icon: AlertCircleIcon, tone: "text-destructive-foreground" };
    case "updateRequired":
      return { icon: DownloadCircle01Icon, tone: "text-warning-foreground" };
    case "recoveryRequired":
    case "unavailable":
      return { icon: DatabaseRestoreIcon, tone: "text-warning-foreground" };
    case "savedLocally":
    case "pendingConfirmation":
    case "caughtUp":
      return null;
  }
};

export const syncIssueOf = (
  shared: {
    readonly sync: SyncHealth;
    readonly storageFull: boolean;
    readonly unavailable: Option.Option<ReplicaUnavailableReason>;
  },
  activity: AsyncResult.AsyncResult<ReplicaSyncActivity, unknown>,
) => {
  const snapshot = AsyncResult.value(activity);
  const status = syncStatusOf({
    unavailable: shared.unavailable,
    snapshot,
    failed: AsyncResult.isFailure(activity),
    full: shared.storageFull,
    health: shared.sync,
  });
  return {
    status,
    issue: syncAttention(status),
    label: syncIssueLabel(status, syncActivityOf(snapshot)),
    key: rejectionKey(syncActivityOf(snapshot)),
  };
};
