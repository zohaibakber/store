import type { StaffState } from "@store/contracts";
import {
  InventoryInsights,
  InventoryReads,
  InventoryStore,
  ReplicaStorageError,
  ReplicaUnavailable,
  type InsightsChange,
  type ReplicaKey,
  type ReplicaUnavailableReason,
  type Stamp,
  type SyncHealth,
  type WorkspaceToken,
  type WorkspaceState,
} from "@store/contracts/replica";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Filter from "effect/Filter";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { ReplicaIdentity } from "@/host/shell-rpcs";
import { ShellClient } from "@/platform/ShellClient";

import { catalogOpenRefused, CatalogOpenFailure } from "./errors";
import { replicaAuthorityOf, type InventoryScope } from "./host";
import {
  forwardedPorts,
  lingeringClients,
  unavailableReason,
  type Client,
  type ForwardedPorts,
  type StoreClient,
} from "./replica-ports";

export type ReadsClient = Client<RpcGroup.Rpcs<typeof InventoryReads>>;
export type InsightsClient = Client<RpcGroup.Rpcs<typeof InventoryInsights>>;
export type TouchedKeys = ReadonlyArray<ReplicaKey>;

type CoreClients = {
  readonly generation: number;
  readonly reads: ReadsClient;
  readonly store: StoreClient;
};

type InsightsClients = {
  readonly insights: InsightsClient;
};

const PORTS_WAIT = "15 seconds";
const FIRST_READ_WAIT = "20 seconds";
const WAKE_WAIT = "5 seconds";

const openRetrySchedule = Schedule.exponential("200 millis").pipe(
  Schedule.jittered,
  Schedule.upTo({ times: 3 }),
);

const subscriptionRetry = Schedule.min([
  Schedule.exponential("250 millis"),
  Schedule.spaced("10 seconds"),
]).pipe(Schedule.jittered);

const subscribe = <A, E>(open: () => Stream.Stream<A, E>) =>
  Stream.suspend(open).pipe(
    Stream.tapError(() => Effect.logWarning("InventoryWorkspace.subscription_failed")),
    Stream.retry(subscriptionRetry),
    Stream.orDie,
  );

const whileHeld = <C, A, E>(
  held: SubscriptionRef.SubscriptionRef<Option.Option<C>>,
  open: (clients: C) => Stream.Stream<A, E>,
) =>
  SubscriptionRef.changes(held).pipe(
    Stream.switchMap(
      Option.match({
        onNone: () => Stream.empty,
        onSome: (clients) => subscribe(() => open(clients)),
      }),
    ),
  );

const decodeIdentity = Schema.decodeUnknownEffect(ReplicaIdentity);

const restarting = () => new ReplicaUnavailable({ reason: "restarting" });

const portsClosed = (port: MessagePort) =>
  Stream.fromEventListener(port, "close").pipe(Stream.take(1), Stream.runDrain);

export class InventoryWorkspace extends Context.Service<
  InventoryWorkspace,
  {
    readonly reads: Effect.Effect<ReadsClient>;
    readonly store: Effect.Effect<StoreClient>;
    readonly insights: Effect.Effect<InsightsClient>;
    readonly generation: Stream.Stream<Option.Option<number>>;
    readonly workspace: Stream.Stream<WorkspaceState>;
    readonly command: <A, E>(
      send: (store: StoreClient) => Effect.Effect<A, E>,
    ) => Effect.Effect<A, E | ReplicaUnavailable>;
    readonly commits: Stream.Stream<TouchedKeys>;
    readonly insightChanges: Stream.Stream<InsightsChange>;
    readonly health: Stream.Stream<SyncHealth>;
    readonly staffState: Stream.Stream<StaffState>;
    readonly unavailable: Stream.Stream<Option.Option<ReplicaUnavailableReason>>;
    readonly storageFull: Stream.Stream<boolean>;
    readonly retryRecovery: Effect.Effect<void>;
    readonly wake: Effect.Effect<void>;
  }
>()("@store/desktop/InventoryWorkspace") {
  static readonly layer = (scope: InventoryScope) =>
    Layer.effect(InventoryWorkspace, openWorkspace(scope));
}

const openOnce = Effect.fn("InventoryWorkspace.openOnce")(function* (scope: InventoryScope) {
  const shell = yield* ShellClient;
  const token = yield* Deferred.make<WorkspaceToken>();
  const core = yield* SubscriptionRef.make(Option.none<CoreClients>());
  const analytics = yield* SubscriptionRef.make(Option.none<InsightsClients>());
  const workspaceState = yield* SubscriptionRef.make(Option.none<WorkspaceState>());
  const storageFull = yield* SubscriptionRef.make(false);
  const readsClient = yield* lingeringClients(InventoryReads);
  const storeClient = yield* lingeringClients(InventoryStore);
  const insightsClient = yield* lingeringClients(InventoryInsights);

  const hold = <C>(
    incoming: Stream.Stream<ForwardedPorts>,
    held: SubscriptionRef.SubscriptionRef<Option.Option<C>>,
    connect: (forwarded: ForwardedPorts) => Effect.Effect<C, never, Scope.Scope>,
  ) =>
    incoming.pipe(
      Stream.switchMap((forwarded) =>
        Stream.fromEffect(
          Effect.gen(function* () {
            const clients = yield* connect(forwarded);
            yield* Effect.acquireRelease(SubscriptionRef.set(held, Option.some(clients)), () =>
              SubscriptionRef.set(held, Option.none()),
            );
            yield* Effect.raceAll(forwarded.ports.map(portsClosed));
          }).pipe(Effect.scoped),
        ),
      ),
      Stream.runDrain,
      Effect.forkScoped({ startImmediately: true }),
    );

  const [corePorts, insightPorts] = yield* forwardedPorts(window).pipe(
    Stream.filterEffect((forwarded) =>
      Deferred.await(token).pipe(
        Effect.map((workspaceToken) => forwarded.message.workspaceToken === workspaceToken),
        Effect.tap((ours) =>
          ours
            ? Effect.void
            : Effect.sync(() => {
                for (const port of forwarded.ports) port.close();
              }),
        ),
      ),
    ),
    Stream.partition((forwarded) =>
      forwarded.message.roles[0] === "reads" ? Result.succeed(forwarded) : Result.fail(forwarded),
    ),
  );
  yield* hold(corePorts, core, ({ message, ports }) =>
    Effect.all({
      generation: Effect.succeed(message.generation),
      reads: readsClient(ports[0]),
      store: storeClient(ports[1]),
    }),
  );
  yield* hold(insightPorts, analytics, ({ ports }) =>
    Effect.all({ insights: insightsClient(ports[0]) }),
  );

  yield* subscribe(() =>
    Stream.unwrap(
      Effect.map(Deferred.await(token), (workspaceToken) =>
        shell.WorkspaceState({ workspaceToken }),
      ),
    ),
  ).pipe(
    Stream.runForEach((state) => SubscriptionRef.set(workspaceState, Option.some(state))),
    Effect.forkScoped,
  );

  const opened = yield* Effect.acquireRelease(
    decodeIdentity({ ...scope, authority: replicaAuthorityOf(scope) }).pipe(
      Effect.flatMap((identity) => shell.ReplicaOpen({ identity })),
      Effect.mapError(catalogOpenRefused),
    ),
    (workspaceOpened) =>
      Effect.ignore(shell.ReplicaClose({ workspaceToken: workspaceOpened.workspaceToken })),
  );
  if (opened.engine !== "sqlite") {
    return yield* new CatalogOpenFailure({ reason: "engineUnavailable" });
  }
  yield* Deferred.succeed(token, opened.workspaceToken);
  yield* SubscriptionRef.changes(core).pipe(
    Stream.filter(Option.isSome),
    Stream.runHead,
    Effect.timeoutOrElse({
      duration: PORTS_WAIT,
      orElse: () => Effect.fail(new CatalogOpenFailure({ reason: "portsTimeout" })),
    }),
  );

  const awaiting = <C, A>(
    held: SubscriptionRef.SubscriptionRef<Option.Option<C>>,
    pick: (clients: C) => A,
  ): Effect.Effect<A> =>
    SubscriptionRef.changes(held).pipe(
      Stream.filterMap(Filter.fromPredicateOption(Option.map(pick))),
      Stream.runHead,
      Effect.flatMap(Option.match({ onNone: () => Effect.never, onSome: Effect.succeed })),
    );

  const reads = awaiting(core, (clients) => clients.reads);
  const store = awaiting(core, (clients) => clients.store);
  const insights = awaiting(analytics, (clients) => clients.insights);

  const generation = SubscriptionRef.changes(core).pipe(
    Stream.map(Option.map((clients) => clients.generation)),
    Stream.changes,
  );

  yield* store.pipe(
    Effect.flatMap((client) => client("SyncActivity", undefined)),
    Effect.mapError(() => new CatalogOpenFailure({ reason: "firstReadFailed" })),
    Effect.timeoutOrElse({
      duration: FIRST_READ_WAIT,
      orElse: () => Effect.fail(new CatalogOpenFailure({ reason: "firstReadTimeout" })),
    }),
  );

  const generationMoved = (started: number) =>
    generation.pipe(
      Stream.filter((current) => !Option.contains(current, started)),
      Stream.runHead,
      Effect.andThen(Effect.fail(restarting())),
    );

  const command = Effect.fn("InventoryWorkspace.command")(function* <A, E>(
    send: (client: StoreClient) => Effect.Effect<A, E>,
  ) {
    const started = yield* SubscriptionRef.get(core);
    if (Option.isNone(started)) {
      const state = yield* SubscriptionRef.get(workspaceState);
      return yield* new ReplicaUnavailable({
        reason: Option.getOrElse(
          unavailableReason(Option.none(), state),
          () => "restarting" as const,
        ),
      });
    }
    return yield* Effect.raceFirst(
      send(started.value.store),
      generationMoved(started.value.generation),
    ).pipe(
      Effect.tap(() => SubscriptionRef.set(storageFull, false)),
      Effect.tapError((failure) =>
        failure instanceof ReplicaStorageError && failure.full === true
          ? SubscriptionRef.set(storageFull, true)
          : Effect.void,
      ),
    );
  });

  const commits = Stream.unwrap(
    Effect.gen(function* () {
      const lastStamp = yield* Ref.make(Option.none<Stamp>());
      return whileHeld(core, ({ store: client }) =>
        Stream.unwrap(
          Effect.map(Ref.get(lastStamp), (after) =>
            client("Commits", Option.isSome(after) ? { after: after.value } : {}),
          ),
        ).pipe(
          Stream.tap((notice) => Ref.set(lastStamp, Option.some(notice.stamp))),
          Stream.map((notice) => notice.touchedKeys),
        ),
      );
    }),
  );

  const shared = <A>(source: Stream.Stream<A>) =>
    Effect.gen(function* () {
      const latest = yield* SubscriptionRef.make(Option.none<A>());
      yield* source.pipe(
        Stream.runForEach((value) => SubscriptionRef.set(latest, Option.some(value))),
        Effect.forkScoped,
      );
      return SubscriptionRef.changes(latest).pipe(
        Stream.filterMap(Filter.fromPredicateOption((value: Option.Option<A>) => value)),
      );
    });

  const insightChanges = whileHeld(analytics, ({ insights: client }) =>
    client("Changes", undefined),
  );

  const health = yield* shared(whileHeld(core, ({ store: client }) => client("Health", undefined)));

  const staffState = yield* shared(
    whileHeld(core, ({ store: client }) => client("StaffState", undefined)),
  );

  const unavailable = Stream.zipLatestWith(
    generation,
    SubscriptionRef.changes(workspaceState),
    unavailableReason,
  ).pipe(Stream.changes);

  return InventoryWorkspace.of({
    reads,
    store,
    insights,
    generation,
    workspace: SubscriptionRef.changes(workspaceState).pipe(
      Stream.filterMap(Filter.fromPredicateOption((state: Option.Option<WorkspaceState>) => state)),
    ),
    command,
    commits,
    insightChanges,
    health,
    staffState,
    unavailable,
    storageFull: SubscriptionRef.changes(storageFull),
    retryRecovery: Effect.ignore(shell.ReplicaRetry({ workspaceToken: opened.workspaceToken })),
    wake: Effect.flatMap(store, (client) => client("WakeSyncUpload", undefined)).pipe(
      Effect.timeout(WAKE_WAIT),
      Effect.ignore,
    ),
  });
});

const openWorkspace = Effect.fn("InventoryWorkspace.open")(
  function* (scope: InventoryScope) {
    const attempt = yield* Scope.fork(yield* Effect.scope);
    return yield* openOnce(scope).pipe(
      Scope.provide(attempt),
      Effect.onError(() => Scope.close(attempt, Exit.void)),
    );
  },
  Effect.retry({
    schedule: openRetrySchedule,
    while: (failure) =>
      failure._tag !== "CatalogOpenFailure" || failure.reason !== "engineUnavailable",
  }),
);
