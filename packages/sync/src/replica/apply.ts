import { type SyncTransactionGroup } from "@store/contracts";
import { commandOutbox, replicaState } from "@store/db/replica.schema";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Array from "effect/Array";
import * as Effect from "effect/Effect";

import {
  admitAuthority,
  APPLIED,
  outcomeOfUnapplied,
  type Admission,
  type AuthorityPayload,
  type IntegrationOutcome,
} from "./admission-authority";
import { loadReplicaState } from "./commands";
import { EMPTY_TOUCHED, mergeTouched, touchedOfChange, type TouchedSet } from "./commit-hub";
import { readDigestFence, type DigestFence } from "./coverage";
import { integrateGroupOverPending, type PendingRowStore } from "./pending";
import { removeEntityRow, writeEntityRow } from "./rows";
import type { ReplicaDb } from "./sql-client/drizzle";
import { encodeGroupJson, loadGenerationState, recordActiveMutations } from "./sqlite/generation";
import { hasPendingProjection, sqlitePendingRows } from "./sqlite/pending-rows";
import type { IntegrateAuthorityInput } from "./store";

const OUTBOX_CHUNK_SIZE = 200;

type PageIntegrationContext = {
  readonly organizationId: string;
  readonly pendingRows: PendingRowStore<EffectDrizzleQueryError> | undefined;
  readonly recordingGeneration: boolean;
};

type AuthorityApplyResult = TouchedSet & {
  readonly outcome: IntegrationOutcome;
  readonly appliedThrough: string;
  readonly digestFence: DigestFence | undefined;
};

const applySettledRows = Effect.fn("ReplicaApply.applySettledRows")(function* (
  tx: ReplicaDb,
  organizationId: string,
  group: SyncTransactionGroup,
) {
  for (const change of group.changes) {
    switch (change.action) {
      case "delete":
        yield* removeEntityRow(tx, organizationId, change.entity, change.entityId);
        break;
      case "upsert":
        yield* writeEntityRow(tx, change.entity, change.row);
        break;
    }
  }
  return mergeTouched(
    ...group.changes.map((change) => touchedOfChange(change.entity, change.entityId)),
  );
});

export const applyGroupRows = Effect.fn("ReplicaApply.applyGroupRows")(function* (
  tx: ReplicaDb,
  organizationId: string,
  group: SyncTransactionGroup,
) {
  return (yield* hasPendingProjection(tx))
    ? yield* integrateGroupOverPending(sqlitePendingRows(tx, organizationId), group)
    : yield* applySettledRows(tx, organizationId, group);
});

export const admitAuthorityWithin = Effect.fn("ReplicaApply.admitAuthorityWithin")(function* (
  tx: ReplicaDb,
  payload: AuthorityPayload,
) {
  return admitAuthority(yield* loadReplicaState(tx), payload);
});

const makePageContext = Effect.fn("ReplicaApply.makePageContext")(function* (
  tx: ReplicaDb,
  organizationId: string,
) {
  const generation = yield* loadGenerationState(tx);
  const hasPending = yield* hasPendingProjection(tx);
  return {
    organizationId,
    pendingRows: hasPending ? sqlitePendingRows(tx, organizationId) : undefined,
    recordingGeneration: generation.standby === "candidate",
  } satisfies PageIntegrationContext;
});

const markOutboxIntegrated = Effect.fn("ReplicaApply.markOutboxIntegrated")(function* (
  tx: ReplicaDb,
  operationIds: ReadonlyArray<string>,
) {
  const uniqueIds = Array.dedupe(operationIds);
  yield* Effect.forEach(
    Array.chunksOf(uniqueIds, OUTBOX_CHUNK_SIZE),
    (chunk) =>
      tx
        .update(commandOutbox)
        .set({ status: "integrated" })
        .where(
          and(
            inArray(commandOutbox.operationId, chunk),
            notInArray(commandOutbox.status, ["rejected", "integrated"]),
          ),
        ),
    { discard: true },
  );
});

const integratePageGroups = Effect.fn("ReplicaApply.integratePageGroups")(function* (
  tx: ReplicaDb,
  organizationId: string,
  groups: ReadonlyArray<SyncTransactionGroup>,
) {
  if (groups.length === 0) return EMPTY_TOUCHED;
  const context = yield* makePageContext(tx, organizationId);
  const touched = yield* Effect.forEach(groups, (group) =>
    context.pendingRows !== undefined
      ? integrateGroupOverPending(context.pendingRows, group)
      : applySettledRows(tx, context.organizationId, group),
  );
  yield* markOutboxIntegrated(
    tx,
    groups.map((group) => group.operationId),
  );
  if (context.recordingGeneration) {
    yield* recordActiveMutations(
      tx,
      groups.map((group) => ({
        kind: "group" as const,
        operationId: group.operationId,
        commitSequence: group.commitSequence,
        payloadJson: encodeGroupJson(group),
      })),
    );
  }
  return mergeTouched(...touched);
});

export const applyAdmission = Effect.fn("ReplicaApply.applyAdmission")(function* (
  tx: ReplicaDb,
  payload: IntegrateAuthorityInput["payload"],
  admission: Admission,
) {
  const state = yield* loadReplicaState(tx);
  if (admission._tag === "pull" || admission._tag === "refuse") {
    return {
      outcome: outcomeOfUnapplied(admission),
      appliedThrough: state.appliedCommitSequence,
      digestFence: undefined,
      ...EMPTY_TOUCHED,
    } satisfies AuthorityApplyResult;
  }
  const touched =
    admission._tag === "apply"
      ? yield* integratePageGroups(tx, state.organizationId, admission.groups)
      : EMPTY_TOUCHED;
  if (admission._tag === "apply") {
    yield* tx
      .update(replicaState)
      .set({
        appliedCommitSequence: admission.through,
        localCommitVersion: state.localCommitVersion + 1,
      })
      .where(eq(replicaState.id, state.id));
  }
  return {
    outcome: admission._tag === "apply" ? APPLIED : outcomeOfUnapplied(admission),
    appliedThrough: admission._tag === "apply" ? admission.through : state.appliedCommitSequence,
    digestFence:
      payload._tag === "liveFrame" || payload.page.digest === undefined
        ? undefined
        : yield* readDigestFence(tx),
    ...touched,
  } satisfies AuthorityApplyResult;
});
