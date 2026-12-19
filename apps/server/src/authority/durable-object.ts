import * as Cloudflare from "@alchemy.run/cloudflare";
import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { RuntimeContext } from "alchemy";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Reactivity from "effect/reactivity/Reactivity";
import * as SqlClient from "effect/sql/SqlClient";
import * as SynchronizedRef from "effect/SynchronizedRef";

import { OrgAuthority, type OrgAuthorityContract } from "../../api";
import { makeWorkerTracing } from "../runtime/tracer";
import { LiveBroadcast, MaintenanceAlarm, OrgAuthorityFacade } from "./facade";
import { makeLiveSockets } from "./live-sockets";

export const OrgAuthorityLive = OrgAuthority.make(
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;
    const crypto = yield* SecureRandom.SecureRandom;
    const digest = yield* Digest.Digest;
    const traced = yield* makeWorkerTracing;
    return Effect.gen(function* () {
      const sql = yield* SqliteClient.make({ storage: state.raw.storage }).pipe(
        Effect.provide(Reactivity.layer),
      );
      const armedAt = yield* SynchronizedRef.make<number | null | undefined>(undefined);
      const alarm = MaintenanceAlarm.of({
        scheduleBy: (at) =>
          SynchronizedRef.updateEffect(armedAt, (known) =>
            Effect.gen(function* () {
              const scheduled = known === undefined ? yield* state.storage.getAlarm() : known;
              if (scheduled !== null && scheduled <= at) return scheduled;
              yield* state.storage.setAlarm(at);
              return at;
            }).pipe(Effect.provide(RuntimeContext.phantom)),
          ),
      });
      const sockets = yield* makeLiveSockets(state, alarm.scheduleBy);
      const live = LiveBroadcast.of({
        publish: (fanout) =>
          Effect.asVoid(sockets.publish(fanout)).pipe(Effect.provide(RuntimeContext.phantom)),
      });
      const context = yield* Layer.build(
        OrgAuthorityFacade.layer.pipe(
          Layer.provide([
            Layer.succeed(SqlClient.SqlClient, sql),
            Layer.succeed(SecureRandom.SecureRandom, crypto),
            Layer.succeed(Digest.Digest, digest),
            Layer.succeed(MaintenanceAlarm, alarm),
            Layer.succeed(LiveBroadcast, live),
          ]),
        ),
      );
      const authority = Context.get(context, OrgAuthorityFacade);
      return {
        register: (actor, request) => traced(authority.register(actor, request)),
        submit: (actor, bodyText) => traced(authority.submit(actor, bodyText)),
        receipt: (actor, operationId) => traced(authority.receipt(actor, operationId)),
        pull: (actor, request) => traced(authority.pull(actor, request)),
        acquireSnapshot: (actor, request) => traced(authority.acquireSnapshot(actor, request)),
        readSnapshotPart: (actor, snapshotId, partNumber) =>
          traced(authority.readSnapshotPart(actor, snapshotId, partNumber)),
        liveHorizon: (actor, replicaId) => traced(authority.liveHorizon(actor, replicaId)),
        stageImportPart: (actor, importId, partNumber, bodyText) =>
          traced(authority.stageImportPart(actor, importId, partNumber, bodyText)),
        commitImport: (actor, importId, request) =>
          traced(authority.commitImport(actor, importId, request)),
        importStatus: (actor, importId) => traced(authority.importStatus(actor, importId)),
        maintain: () => traced(authority.maintain()),
        fetch: traced(sockets.admit(authority.liveHorizon)),
        webSocketMessage: sockets.webSocketMessage,
        webSocketClose: sockets.webSocketClose,
        alarm: () =>
          SynchronizedRef.set(armedAt, undefined).pipe(
            Effect.andThen(authority.maintain()),
            Effect.andThen(sockets.sweep()),
            traced,
          ),
      } satisfies OrgAuthorityContract;
    });
  }).pipe(Effect.provide([SecureRandom.layerWebCrypto, Digest.layerWebCrypto])),
);
