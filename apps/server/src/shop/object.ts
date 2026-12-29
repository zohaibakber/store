import type * as Cloudflare from "@alchemy.run/cloudflare";
import {
  AcquireSnapshotResult,
  ImportStatus,
  RegisterReplicaResult,
  syncProtocolError,
  SyncSubmitCommandRequest,
} from "@store/contracts";
import { RuntimeContext } from "alchemy";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SynchronizedRef from "effect/SynchronizedRef";

import type { OrgAuthorityContract } from "../../api";
import type { Actor } from "../authority/engine";
import { AuthorityRequestMalformed } from "../authority/errors";
import { makeLiveSockets } from "../authority/live-sockets";
import type { Call } from "./call";
import type { Shop } from "./wasm";

const register = Schema.decodeUnknownSync(Schema.fromJsonString(RegisterReplicaResult));
const acquired = Schema.decodeUnknownSync(Schema.fromJsonString(AcquireSnapshotResult));
const part = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ json: Schema.String, sha256: Schema.String })),
);
const horizon = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ epoch: Schema.String, horizon: Schema.String })),
);
const status = Schema.decodeUnknownSync(Schema.fromJsonString(ImportStatus));
const report = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      floorBefore: Schema.String,
      floorAfter: Schema.String,
      deletedTransactions: Schema.Natural,
      expiredLeases: Schema.Natural,
      prunedSnapshots: Schema.Natural,
      builtSnapshot: Schema.Boolean,
      sweptImportParts: Schema.Natural,
      more: Schema.Boolean,
    }),
  ),
);
const valid = Schema.decodeUnknownOption(Schema.fromJsonString(SyncSubmitCommandRequest));
const malformed = () =>
  new AuthorityRequestMalformed({
    message: "The command envelope is not valid JSON of the expected shape.",
  });

export const makeShopObject = Effect.fn("Shop.object")(function* (
  state: Cloudflare.DurableObjectState["Service"],
  shop: Pick<Shop, "call">,
) {
  const storage = state.raw.storage;
  const armed = yield* SynchronizedRef.make<number | undefined>(undefined);
  const schedule = (at: number) =>
    SynchronizedRef.updateEffect(armed, (known) =>
      Effect.promise(async () => {
        const current = known ?? (await storage.getAlarm());
        if (current !== null && current <= at) return current;
        await storage.setAlarm(at);
        return at;
      }),
    );
  const sockets = yield* makeLiveSockets(state, schedule);
  const run = Effect.fnUntraced(function* (actor: Actor, call: Call) {
    const result = shop.call(actor, call);
    if (result.kind === "malformed") return yield* malformed();
    if (result.kind === "refused")
      return yield* syncProtocolError(result.error.code, result.error.message);
    if (result.publish)
      yield* sockets.publish(result.publish).pipe(Effect.provide(RuntimeContext.phantom));
    if (result.delay !== null) yield* schedule((yield* Clock.currentTimeMillis) + result.delay);
    return result.json;
  });
  const liveHorizon = (actor: Actor, replicaId: string) =>
    Effect.map(run(actor, { method: "liveHorizon", replicaId }), horizon);
  const maintain = () =>
    run({ organizationId: "system", userId: "system" }, { method: "maintain" }).pipe(
      Effect.map(report),
      Effect.orDie,
    );
  return {
    register: (actor, request) => Effect.map(run(actor, { method: "register", request }), register),
    submit: (actor, body) =>
      valid(body)._tag === "None"
        ? Effect.fail(malformed())
        : run(actor, { method: "submit", body }),
    receipt: (actor, operationId) =>
      Effect.map(run(actor, { method: "receipt", operationId }), (json) =>
        json === "null" ? null : json,
      ),
    pull: (actor, request) => run(actor, { method: "pull", request }),
    acquireSnapshot: (actor, request) =>
      Effect.map(run(actor, { method: "acquireSnapshot", request }), acquired),
    readSnapshotPart: (actor, snapshotId, partNumber) =>
      Effect.map(run(actor, { method: "readSnapshotPart", snapshotId, partNumber }), part),
    liveHorizon,
    stageImportPart: (actor, importId, partNumber, body) =>
      run(actor, { method: "stageImportPart", importId, partNumber, body }),
    commitImport: (actor, importId, request) =>
      run(actor, { method: "commitImport", importId, request }),
    importStatus: (actor, importId) =>
      Effect.map(run(actor, { method: "importStatus", importId }), (json) => {
        const reply = status(json);
        return reply._tag === "committed"
          ? { _tag: "committed" as const, json: JSON.stringify(reply.result) }
          : reply;
      }),
    maintain,
    fetch: sockets.admit(liveHorizon),
    webSocketMessage: sockets.webSocketMessage,
    webSocketClose: sockets.webSocketClose,
    alarm: () =>
      SynchronizedRef.set(armed, undefined).pipe(
        Effect.andThen(maintain),
        Effect.andThen(sockets.sweep),
        Effect.asVoid,
      ),
  } satisfies OrgAuthorityContract;
});
