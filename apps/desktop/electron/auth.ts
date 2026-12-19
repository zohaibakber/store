import {
  AuthClient,
  AuthorizationCode,
  TokenSet,
  nativeClient,
  type AuthClientError,
  type AuthOrganizationMembership,
  type IdentifyInput,
  type IssuedSession,
  type LoginRoute,
  type UpdateOrganizationInput,
} from "@store/auth";
import { unauthenticatedWorkspace, withWorkspaceOnline, WorkspaceSnapshot } from "@store/contracts";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as LayerRef from "effect/LayerRef";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { app, net, safeStorage } from "electron";

import type { SignInCredentials } from "../src/host/shell-rpcs";
import { PrivateFiles } from "./private-files";
import { ShellEvents } from "./shell-events";
import {
  adoptAuthenticatedSnapshot,
  adoptSessionTokens,
  renewSessionSnapshot,
  resumeSessionSnapshot,
  SessionPersistFailed,
  type SessionSnapshotHooks,
} from "./workspace/session-broker";
import { SessionHttp, layerSessionHttp, type RequestError } from "./workspace/session-http";

const canPersistEncryptedSession = Effect.promise(() =>
  safeStorage.isAsyncEncryptionAvailable(),
).pipe(
  Effect.map(
    (available) =>
      available &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
  ),
);

const encrypt = (text: string) => Effect.tryPromise(() => safeStorage.encryptStringAsync(text));

const PersistedAuth = Schema.Struct({ snapshot: WorkspaceSnapshot, tokens: TokenSet });
type PersistedAuth = typeof PersistedAuth.Type;

const PersistedAuthJson = Schema.fromJsonString(PersistedAuth);

const unauthenticated = (isOnline: boolean, workspaceError: string | null = null) =>
  unauthenticatedWorkspace({ isOnline, workspaceError });

const netFetch: typeof fetch = (url, init) => net.fetch(url instanceof URL ? url.href : url, init);

const netHttp = FetchHttpClient.layer.pipe(
  Layer.provide(Layer.succeed(FetchHttpClient.Fetch, netFetch)),
);

const persistenceError = (cause: unknown) =>
  new SessionPersistFailed({ message: "Could not persist the authenticated session.", cause });

const desktopClient = nativeClient("Tabaaq Desktop");

class GoogleSignInFailure extends Schema.TaggedError<GoogleSignInFailure>()("GoogleSignInFailure", {
  message: Schema.String,
}) {}

const googleCallbackInvalid = () =>
  new GoogleSignInFailure({ message: "The Google callback is invalid." });

const googleSignInNotStarted = () =>
  new GoogleSignInFailure({
    message: "This Google sign-in is no longer active. Choose Continue with Google again.",
  });

const googleProofFailed = () =>
  new GoogleSignInFailure({ message: "Could not start Google sign-in." });

const PkceChallenge = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{43}$/u)).pipe(
  Schema.brand("PkceChallenge"),
);

const decodePkceChallenge = Schema.decodeUnknownEffect(PkceChallenge);
const decodePersistedAuth = Schema.decodeUnknownEffect(PersistedAuthJson);
const encodePersistedAuth = Schema.encodeEffect(PersistedAuthJson);
const decodeAuthorizationCode = Schema.decodeUnknownEffect(AuthorizationCode);

const proofKey = Effect.fnUntraced(function* (
  random: SecureRandom.SecureRandom["Service"],
  digest: Digest.Digest["Service"],
) {
  const verifier = Base64Url.encode(yield* random.randomBytes(32));
  const hash = yield* digest.digest(Digest.sha256, new TextEncoder().encode(verifier));
  const codeChallenge = yield* decodePkceChallenge(Base64Url.encode(hash));
  return { verifier: Redacted.make(verifier), codeChallenge };
}, Effect.mapError(googleProofFailed));

const persistence = (files: PrivateFiles["Service"], pathService: Path.Path) => {
  const storagePath = () => pathService.join(app.getPath("userData"), "auth", "session.bin");
  const store = (text: string) =>
    Effect.flatMap(encrypt(text), (bytes) => files.replace(storagePath(), bytes));
  return {
    forgetPersisted: Effect.ignore(files.remove(storagePath())),
    readPersisted: Effect.gen(function* () {
      const encrypted = yield* files.readBytes(storagePath());
      if (Option.isNone(encrypted) || !(yield* canPersistEncryptedSession)) {
        return Option.none<PersistedAuth>();
      }
      const { result, shouldReEncrypt } = yield* Effect.tryPromise(() =>
        safeStorage.decryptStringAsync(Buffer.from(encrypted.value)),
      );
      if (shouldReEncrypt) yield* Effect.ignore(store(result));
      return Option.some(yield* decodePersistedAuth(result));
    }).pipe(Effect.orElseSucceed(Option.none<PersistedAuth>)),
    writePersisted: (value: PersistedAuth) =>
      Effect.gen(function* () {
        const text = yield* encodePersistedAuth(value);
        yield* (yield* canPersistEncryptedSession) ? store(text) : files.remove(storagePath());
      }),
  };
};

export interface DesktopAuthOptions {
  readonly apiBaseUrl: string;
  readonly authBaseUrl: string;
}

const makeDesktopAuth = Effect.fnUntraced(function* (options: DesktopAuthOptions) {
  const { forgetPersisted, readPersisted, writePersisted } = persistence(
    yield* PrivateFiles,
    yield* Path.Path,
  );
  const random = yield* SecureRandom.SecureRandom;
  const digest = yield* Digest.Digest;
  const events = yield* ShellEvents;
  const snapshot = yield* Ref.make<WorkspaceSnapshot>(unauthenticated(false));
  const googleVerifier = yield* Ref.make(Option.none<Redacted.Redacted<string>>());
  const transitions = yield* Semaphore.make(1);
  const accessTokens = yield* PubSub.unbounded<Redacted.Redacted<string> | null>();

  const hooks: SessionSnapshotHooks = {
    current: Ref.get(snapshot),
    publish: (next) =>
      Ref.set(snapshot, next).pipe(
        Effect.andThen(PubSub.publish(events.session, next)),
        Effect.as(next),
      ),
    clearAuthenticated: forgetPersisted,
    persistAuthenticated: (workspace, tokens) =>
      Effect.mapError(writePersisted({ snapshot: workspace, tokens }), persistenceError),
  };

  const sessionHttp = yield* LayerRef.make(
    layerSessionHttp({
      apiBaseUrl: options.apiBaseUrl,
      authBaseUrl: options.authBaseUrl,
      onRefreshed: (refreshed, tokens) =>
        adoptAuthenticatedSnapshot(hooks, refreshed.workspace, tokens).pipe(
          Effect.andThen(PubSub.publish(accessTokens, Redacted.make(tokens.accessToken))),
        ),
      onRejected: hooks
        .publish(unauthenticated(true))
        .pipe(Effect.andThen(PubSub.publish(accessTokens, null)), Effect.andThen(forgetPersisted)),
    }).pipe(Layer.provide(netHttp)),
    { idleTimeToLive: Duration.infinity },
  );

  const withSession = <A, E>(effect: Effect.Effect<A, E, SessionHttp>): Effect.Effect<A, E> =>
    Effect.scoped(
      Effect.flatMap(sessionHttp.contextEffect, (context) =>
        Effect.provideContext(effect, context),
      ),
    );

  const authClient = yield* LayerRef.make(
    AuthClient.layer({ baseUrl: options.authBaseUrl }).pipe(Layer.provide(netHttp)),
    { idleTimeToLive: Duration.infinity },
  );
  const signIn = Effect.scoped(Effect.map(authClient.contextEffect, Context.get(AuthClient)));

  const restored = yield* Effect.cached(
    Effect.tap(readPersisted, (persisted) =>
      Option.isSome(persisted)
        ? Ref.set(snapshot, withWorkspaceOnline(persisted.value.snapshot, false))
        : Effect.void,
    ).pipe(Effect.uninterruptible),
  );

  const current = Ref.get(snapshot);

  const adopt = (issued: IssuedSession) =>
    transitions.withPermit(withSession(adoptSessionTokens(hooks, issued)));

  const takeGoogleVerifier = Ref.getAndSet(googleVerifier, Option.none()).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(googleSignInNotStarted()),
        onSome: (verifier) => Effect.succeed(verifier),
      }),
    ),
  );

  return DesktopAuth.of({
    session: Effect.andThen(restored, current),
    initialize: Effect.flatMap(
      restored,
      Option.match({
        onNone: () => current,
        onSome: (persisted) => withSession(resumeSessionSnapshot(hooks, persisted.tokens)),
      }),
    ).pipe(Effect.tap((initial) => PubSub.publish(events.session, initial))),
    identify: Effect.fn("DesktopAuth.identify")(function* (input: IdentifyInput) {
      const client = yield* signIn;
      return yield* client.identify(input);
    }),
    authenticate: Effect.fn("DesktopAuth.authenticate")(function* (credentials: SignInCredentials) {
      const client = yield* signIn;
      const issued = yield* client.authenticate({ ...credentials, client: desktopClient });
      return yield* adopt(issued);
    }),
    beginGoogle: Effect.fn("DesktopAuth.beginGoogle")(function* (redirectUri: string) {
      const client = yield* signIn;
      const { verifier, codeChallenge } = yield* proofKey(random, digest);
      const authorization = yield* client.beginGoogle({
        redirectUri,
        codeChallenge,
        client: desktopClient,
      });
      yield* Ref.set(googleVerifier, Option.some(verifier));
      return authorization.url;
    }),
    completeGoogle: Effect.fn("DesktopAuth.completeGoogle")(function* (code: string) {
      const authorizationCode = yield* decodeAuthorizationCode(code).pipe(
        Effect.mapError(googleCallbackInvalid),
      );
      const verifier = yield* takeGoogleVerifier;
      const client = yield* signIn;
      const issued = yield* client.exchangeGoogle({
        code: authorizationCode,
        codeVerifier: Redacted.value(verifier),
        client: desktopClient,
      });
      return yield* adopt(issued);
    }),
    renewSession: transitions.withPermit(withSession(renewSessionSnapshot(hooks))),
    signOut: transitions.withPermit(
      withSession(
        Effect.gen(function* () {
          const session = yield* SessionHttp;
          yield* session.settled;
          const tokens = yield* session.tokens;
          yield* session.setTokens(null);
          yield* session.logout(tokens).pipe(Effect.ignore);
          yield* hooks.publish(unauthenticated(true));
          yield* PubSub.publish(accessTokens, null);
          yield* forgetPersisted;
        }),
      ),
    ),
    updateOrganization: (input) =>
      withSession(SessionHttp.use((session) => session.updateOrganization(input))),
    accessTokens: Stream.fromPubSub(accessTokens),
    liveAccessToken: (force) =>
      withSession(SessionHttp.use((session) => session.ensureFreshAccess(force))).pipe(
        Effect.map((access) => (access === null ? null : Redacted.make(access.accessToken))),
      ),
    withSession,
  });
});

export class DesktopAuth extends Context.Service<
  DesktopAuth,
  {
    readonly session: Effect.Effect<WorkspaceSnapshot>;
    readonly initialize: Effect.Effect<WorkspaceSnapshot>;
    readonly identify: (input: IdentifyInput) => Effect.Effect<LoginRoute, AuthClientError>;
    readonly authenticate: (
      credentials: SignInCredentials,
    ) => Effect.Effect<WorkspaceSnapshot, AuthClientError>;
    readonly beginGoogle: (
      redirectUri: string,
    ) => Effect.Effect<string, AuthClientError | GoogleSignInFailure>;
    readonly completeGoogle: (
      code: string,
    ) => Effect.Effect<WorkspaceSnapshot, AuthClientError | GoogleSignInFailure>;
    readonly renewSession: Effect.Effect<WorkspaceSnapshot, RequestError>;
    readonly signOut: Effect.Effect<void>;
    readonly updateOrganization: (
      input: UpdateOrganizationInput,
    ) => Effect.Effect<AuthOrganizationMembership, RequestError>;
    readonly accessTokens: Stream.Stream<Redacted.Redacted<string> | null>;
    readonly liveAccessToken: (
      force: boolean,
    ) => Effect.Effect<Redacted.Redacted<string> | null, RequestError>;
    readonly withSession: <A, E>(effect: Effect.Effect<A, E, SessionHttp>) => Effect.Effect<A, E>;
  }
>()("@store/desktop/DesktopAuth") {
  static readonly layer = (options: DesktopAuthOptions) =>
    Layer.effect(DesktopAuth, makeDesktopAuth(options));
}
