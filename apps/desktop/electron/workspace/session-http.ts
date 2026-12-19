import {
  AuthHttpApi,
  TokenSet,
  authHttpErrorStatus,
  sessionEndingCodes,
  type AuthHttpError,
  type AuthOrganizationMembership,
  type IssuedSession,
  type RefreshedSession,
  type RefreshInput,
  type UpdateOrganizationInput,
} from "@store/auth";
import type { OrganizationId, UserId } from "@store/contracts";
import { AuthenticatedWorkspaceSnapshot, WorkspaceSnapshot } from "@store/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";
import * as SynchronizedRef from "effect/SynchronizedRef";

const ACCESS_TOKEN_REFRESH_SKEW_MS = 30_000;
const REFRESH_TIMEOUT = Duration.seconds(30);
const INVALID_RESPONSE = "INVALID_RESPONSE";
const NETWORK_ERROR = "NETWORK_ERROR";
const SESSION_SUPERSEDED = "SESSION_SUPERSEDED";

const RequestFailure = Schema.Struct({
  message: Schema.optional(Schema.String),
  error: Schema.optional(
    Schema.Union([
      Schema.String,
      Schema.Struct({
        code: Schema.optional(Schema.String),
        message: Schema.optional(Schema.String),
      }),
    ]),
  ),
});

export class RequestError extends Schema.TaggedError<RequestError>()("Workspace.RequestError", {
  message: Schema.String,
  status: Schema.Number,
  code: Schema.optionalKey(Schema.String),
  refresh: Schema.optionalKey(Schema.Literals(["failed", "succeeded"])),
}) {}

const RefreshedTokenSet = TokenSet.pipe(
  Schema.fieldsAssign({ workspace: AuthenticatedWorkspaceSnapshot }),
);
interface RefreshedTokenSet extends Schema.Schema.Type<typeof RefreshedTokenSet> {}

type UnrefreshedTokenSet = TokenSet & { readonly workspace?: undefined };

type SessionAccess = RefreshedTokenSet | UnrefreshedTokenSet | null;

const refreshedTokens = (refreshed: TokenSet): TokenSet =>
  Struct.pick(refreshed, ["accessToken", "accessExpiresAt", "refreshToken", "refreshExpiresAt"]);

const isAccessTokenFresh = (tokens: TokenSet | null, now: number) =>
  tokens != null && tokens.accessExpiresAt > now + ACCESS_TOKEN_REFRESH_SKEW_MS;

const needsRefresh = (tokens: TokenSet | null, force: boolean, now: number) =>
  !!tokens?.refreshToken && (force || !isAccessTokenFresh(tokens, now));

const refreshInput = (tokens: TokenSet | null): RefreshInput | undefined =>
  tokens?.refreshToken === undefined
    ? undefined
    : { refreshToken: Redacted.make(tokens.refreshToken) };

const decodeRequestFailure = Schema.decodeUnknownOption(RequestFailure);
const isString = Schema.is(Schema.String);

const requestErrorFromPayload = (payload: Schema.Json | null, status: number): RequestError => {
  const failure = decodeRequestFailure(payload).pipe(Option.getOrNull);
  const nested = failure?.error;
  const message =
    failure?.message ??
    (isString(nested) ? nested : nested?.message) ??
    `Request failed (${status})`;
  const code = nested !== undefined && !isString(nested) ? nested.code : undefined;
  if (code !== undefined) return new RequestError({ message, status, code });
  return new RequestError({ message, status });
};

const invalidResponse = () =>
  new RequestError({
    message: "The server returned an invalid response.",
    status: 502,
    code: INVALID_RESPONSE,
  });

export const isUnreachable = (error: RequestError) =>
  error.status === 0 && error.code === NETWORK_ERROR;

const superseded = () =>
  new RequestError({
    message: "The session changed while the request was in flight.",
    status: 409,
    code: SESSION_SUPERSEDED,
  });

export const isSupersededSession = (error: RequestError) => error.code === SESSION_SUPERSEDED;

const refreshTimedOut = () =>
  new RequestError({
    message: "The session refresh timed out.",
    status: 0,
    code: NETWORK_ERROR,
  });

const withRefresh = (error: RequestError, refresh: "failed" | "succeeded") => {
  const { message, status, code } = error;
  return code === undefined
    ? new RequestError({ message, status, refresh })
    : new RequestError({ message, status, code, refresh });
};

const isSuccessStatus = (status: number) => status >= 200 && status < 300;

export const isRejectedStatus = (status: number) => status === 401 || status === 403;

const failedResponse = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.option,
    Effect.map((payload) => requestErrorFromPayload(Option.getOrNull(payload), response.status)),
  );

const fromClientError = (error: HttpClientError.HttpClientError): Effect.Effect<RequestError> => {
  const response = error.response;
  if (response !== undefined) {
    return isSuccessStatus(response.status)
      ? Effect.succeed(invalidResponse())
      : failedResponse(response);
  }
  const reason = error.reason;
  const cause = "cause" in reason ? reason.cause : undefined;
  return Effect.succeed(
    new RequestError({
      message: cause instanceof Error ? cause.message : error.message,
      status: 0,
      code: reason._tag === "TransportError" ? NETWORK_ERROR : "INVALID_REQUEST",
    }),
  );
};

type SessionFailure =
  | RequestError
  | HttpClientError.HttpClientError
  | Schema.SchemaError
  | AuthHttpError;

const toRequestError = (failure: SessionFailure): Effect.Effect<RequestError> => {
  if (failure instanceof RequestError) return Effect.succeed(failure);
  if (HttpClientError.isHttpClientError(failure)) return fromClientError(failure);
  if (failure instanceof Schema.SchemaError) return Effect.succeed(invalidResponse());
  return Effect.succeed(
    new RequestError({
      message: failure.error.message,
      status: authHttpErrorStatus(failure._tag),
      code: failure.error.code,
    }),
  );
};

const asRequestError = <A, R>(effect: Effect.Effect<A, SessionFailure, R>) =>
  effect.pipe(Effect.catch((failure) => Effect.flatMap(toRequestError(failure), Effect.fail)));

const workspaceBody = HttpIncomingMessage.schemaBodyJson(WorkspaceSnapshot);

const decodeWorkspaceResponse = (response: HttpClientResponse.HttpClientResponse) =>
  isSuccessStatus(response.status)
    ? asRequestError(workspaceBody(response))
    : Effect.flatMap(failedResponse(response), Effect.fail);

const normalizeApiBaseUrl = (baseUrl: string) =>
  baseUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

const normalizeAuthBaseUrl = (baseUrl: string) => baseUrl.replace(/\/$/, "");

interface SessionHttpOptions {
  readonly apiBaseUrl: string;
  readonly authBaseUrl: string;
  readonly onRefreshed: (refreshed: RefreshedTokenSet, tokens: TokenSet) => Effect.Effect<void>;
  readonly onRejected: Effect.Effect<void>;
}

interface SessionHttpApi {
  readonly apiBaseUrl: string;
  readonly authBaseUrl: string;
  readonly tokens: Effect.Effect<TokenSet | null>;
  readonly setTokens: (tokens: TokenSet | null) => Effect.Effect<void>;
  readonly adopt: (issued: IssuedSession) => Effect.Effect<WorkspaceSnapshot, RequestError>;
  readonly ensureFreshAccess: (force?: boolean) => Effect.Effect<SessionAccess, RequestError>;
  readonly renewAccess: Effect.Effect<RefreshedTokenSet | null, RequestError>;
  readonly settled: Effect.Effect<void>;
  readonly http: HttpClient.HttpClient.With<HttpClientError.HttpClientError | RequestError>;
  readonly workspace: Effect.Effect<WorkspaceSnapshot, RequestError>;
  readonly updateOrganization: (
    input: UpdateOrganizationInput,
  ) => Effect.Effect<AuthOrganizationMembership, RequestError>;
  readonly logout: (tokens: TokenSet | null) => Effect.Effect<void, RequestError>;
}

export class SessionHttp extends Context.Service<SessionHttp, SessionHttpApi>()(
  "@store/desktop/SessionHttp",
) {}

type Rotation =
  | { readonly _tag: "Skipped" }
  | { readonly _tag: "Rejected" }
  | { readonly _tag: "Refreshed"; readonly refreshed: RefreshedTokenSet };

type Flight = Fiber.Fiber<RefreshedTokenSet | null, RequestError>;

interface Principal {
  readonly user: UserId;
  readonly organization: OrganizationId | null;
}

interface SessionState {
  readonly owner: number;
  readonly principal: Principal | undefined;
  readonly tokens: TokenSet | null;
  readonly flight: Flight | undefined;
}

interface Grant {
  readonly owner: number;
  readonly tokens: TokenSet | null;
}

const skipped: Rotation = { _tag: "Skipped" };
const rejected: Rotation = { _tag: "Rejected" };

const decodeWorkspace = Schema.decodeUnknownEffect(AuthenticatedWorkspaceSnapshot);

const issuedWorkspace = Schema.decodeUnknownOption(AuthenticatedWorkspaceSnapshot);

const refreshedSession = (session: RefreshedSession) =>
  decodeWorkspace(session.workspace).pipe(
    Effect.map((workspace): Rotation => ({
      _tag: "Refreshed",
      refreshed: Struct.assign(refreshedTokens(session), { workspace }),
    })),
  );

const principalOf = (workspace: AuthenticatedWorkspaceSnapshot): Principal => ({
  user: workspace.user.id,
  organization: workspace.activeOrganization?.id ?? null,
});

const samePrincipal = (left: Principal, right: Principal) =>
  left.user === right.user && left.organization === right.organization;

const withAccess = (request: HttpClientRequest.HttpClientRequest, tokens: TokenSet | null) =>
  tokens === null ? request : HttpClientRequest.bearerToken(request, tokens.accessToken);

const makeSessionHttp = Effect.fnUntraced(function* (options: SessionHttpOptions) {
  const base = yield* HttpClient.HttpClient;
  const scope = yield* Effect.scope;
  const apiBaseUrl = normalizeApiBaseUrl(options.apiBaseUrl);
  const authBaseUrl = normalizeAuthBaseUrl(options.authBaseUrl);
  const state = yield* SynchronizedRef.make<SessionState>({
    owner: 0,
    principal: undefined,
    tokens: null,
    flight: undefined,
  });

  const sessionApi = yield* HttpApiClient.group(AuthHttpApi, {
    group: "session",
    httpClient: base,
    baseUrl: authBaseUrl,
  });

  const tokens = Effect.map(SynchronizedRef.get(state), (current) => current.tokens);

  const rotate = Effect.flatMap(tokens, (current) => {
    const payload = refreshInput(current);
    if (payload === undefined) return Effect.succeed(skipped);
    return sessionApi.refresh({ payload }).pipe(
      Effect.timeoutOrElse({
        duration: REFRESH_TIMEOUT,
        orElse: () => Effect.fail(refreshTimedOut()),
      }),
      Effect.flatMap(refreshedSession),
      Effect.catchTag("Unauthenticated", (failure) =>
        sessionEndingCodes.has(failure.error.code)
          ? Effect.succeed(rejected)
          : Effect.fail(failure),
      ),
      asRequestError,
      Effect.mapError((error) => withRefresh(error, "failed")),
    );
  });

  const commit = (
    current: SessionState,
    flight: Fiber.Fiber<unknown, unknown>,
    rotation: Rotation,
  ): Effect.Effect<readonly [RefreshedTokenSet | null, SessionState]> => {
    if (current.flight !== flight) {
      return Effect.succeed([null, current] as const);
    }
    switch (rotation._tag) {
      case "Skipped":
        return Effect.succeed([null, { ...current, flight: undefined }] as const);
      case "Rejected":
        return Effect.as(options.onRejected, [
          null,
          { ...current, principal: undefined, tokens: null, flight: undefined },
        ] as const);
      case "Refreshed": {
        const principal = principalOf(rotation.refreshed.workspace);
        const continues =
          current.tokens !== null &&
          (current.principal === undefined || samePrincipal(current.principal, principal));
        const granted = refreshedTokens(rotation.refreshed);
        const next: SessionState = {
          owner: continues ? current.owner : current.owner + 1,
          principal,
          tokens: granted,
          flight: undefined,
        };
        return Effect.as(options.onRefreshed(rotation.refreshed, granted), [
          rotation.refreshed,
          next,
        ] as const);
      }
    }
  };

  const runFlight = Effect.withFiber((flight) =>
    rotate.pipe(
      Effect.flatMap((rotation) =>
        SynchronizedRef.modifyEffect(state, (current) => commit(current, flight, rotation)),
      ),
      Effect.onError(() =>
        SynchronizedRef.update(state, (current) =>
          current.flight === flight ? { ...current, flight: undefined } : current,
        ),
      ),
    ),
  );

  const refresh = SynchronizedRef.modifyEffect(state, (current) =>
    current.flight === undefined
      ? Effect.map(
          Effect.forkIn(runFlight, scope),
          (flight) => [flight, { ...current, flight }] as const,
        )
      : Effect.succeed([current.flight, current] as const),
  ).pipe(
    Effect.uninterruptible,
    Effect.flatMap(Fiber.await),
    Effect.flatMap((exit) => (Exit.hasInterrupts(exit) ? Effect.succeed(null) : exit)),
  );

  const ensureFreshAccess = Effect.fnUntraced(function* (
    force = false,
  ): Effect.fn.Return<SessionAccess, RequestError> {
    const now = yield* Clock.currentTimeMillis;
    const current = yield* tokens;
    return needsRefresh(current, force, now) ? yield* refresh : current;
  });

  const settled = SynchronizedRef.get(state).pipe(
    Effect.flatMap(({ flight }) =>
      flight === undefined ? Effect.void : Effect.asVoid(Fiber.await(flight)),
    ),
  );

  const renewAccess = Effect.andThen(settled, refresh);

  const replaceTokens = (next: TokenSet | null, principal: Principal | undefined) =>
    SynchronizedRef.modify(state, (current): readonly [Flight | undefined, SessionState] => [
      current.flight,
      { owner: current.owner + 1, principal, tokens: next, flight: undefined },
    ]).pipe(
      Effect.flatMap((flight) => (flight === undefined ? Effect.void : Fiber.interrupt(flight))),
    );

  const setTokens = (next: TokenSet | null) => replaceTokens(next, undefined);

  const currentGrant = Effect.map(SynchronizedRef.get(state), (current): Grant => ({
    owner: current.owner,
    tokens: current.tokens,
  }));

  const rotatedFrom = (grant: Grant, current: Grant) =>
    current.tokens !== null && current.tokens.accessToken !== grant.tokens?.accessToken;

  const authorize = Effect.andThen(ensureFreshAccess(), currentGrant);

  const replayAccess = (grant: Grant): Effect.Effect<TokenSet | null, RequestError> =>
    Effect.gen(function* () {
      const current = yield* currentGrant;
      if (current.owner !== grant.owner || current.tokens === null) return null;
      if (!rotatedFrom(grant, current)) yield* ensureFreshAccess(true);
      const next = yield* currentGrant;
      return next.owner === grant.owner && rotatedFrom(grant, next) ? next.tokens : null;
    });

  const exchange = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
    const grant = yield* authorize;
    const response = yield* base.execute(withAccess(request, grant.tokens));
    if (response.status !== 401) return response;
    const next = yield* replayAccess(grant);
    if (next === null) return response;
    yield* Effect.ignore(Stream.runDrain(response.stream));
    return yield* base.execute(withAccess(request, next));
  });

  const http = HttpClient.makeWith(
    (request: Effect.Effect<HttpClientRequest.HttpClientRequest>) =>
      Effect.flatMap(request, exchange),
    (request) => Effect.succeed(request),
  ).pipe(
    HttpClient.transformResponse(
      Effect.provideService(FetchHttpClient.RequestInit, { credentials: "omit" }),
    ),
  );

  const admit = (owner: number, live: boolean, exit: Exit.Exit<WorkspaceSnapshot, RequestError>) =>
    SynchronizedRef.modify(
      state,
      (current): readonly [Exit.Exit<WorkspaceSnapshot, RequestError>, SessionState] => {
        if (current.owner !== owner) return [Exit.fail(superseded()), current];
        if (Exit.isFailure(exit)) return [exit, current];
        if (live && current.tokens === null) return [Exit.fail(superseded()), current];
        const snapshot = exit.value;
        return snapshot.status === "authenticated" && current.principal === undefined
          ? [exit, { ...current, principal: principalOf(snapshot) }]
          : [exit, current];
      },
    );

  const workspace = Effect.gen(function* () {
    const start = yield* currentGrant;
    const exit = yield* http.get(`${apiBaseUrl}/api/auth/session`).pipe(
      asRequestError,
      Effect.flatMap(decodeWorkspaceResponse),
      Effect.catch((error) =>
        Effect.flatMap(currentGrant, (end) =>
          Effect.fail(
            isRejectedStatus(error.status) &&
              error.refresh === undefined &&
              end.owner === start.owner &&
              rotatedFrom(start, end)
              ? withRefresh(error, "succeeded")
              : error,
          ),
        ),
      ),
      Effect.exit,
    );
    return yield* yield* admit(start.owner, start.tokens !== null, exit);
  });

  const adopt = (issued: IssuedSession): Effect.Effect<WorkspaceSnapshot, RequestError> => {
    const granted = refreshedTokens(issued);
    return Option.match(issuedWorkspace(issued.workspace), {
      onNone: () => Effect.andThen(setTokens(granted), workspace),
      onSome: (snapshot) => Effect.as(replaceTokens(granted, principalOf(snapshot)), snapshot),
    });
  };

  const organizationApi = yield* HttpApiClient.group(AuthHttpApi, {
    group: "organization",
    httpClient: http,
    baseUrl: authBaseUrl,
  });

  return SessionHttp.of({
    apiBaseUrl,
    authBaseUrl,
    tokens,
    setTokens,
    adopt,
    ensureFreshAccess,
    renewAccess,
    settled,
    http,
    workspace,
    updateOrganization: (payload) => asRequestError(organizationApi.update({ payload })),
    logout: (granted) =>
      Effect.suspend(() => {
        const payload = refreshInput(granted);
        return payload === undefined
          ? Effect.void
          : asRequestError(sessionApi.logout({ payload })).pipe(Effect.asVoid);
      }),
  });
});

export const layerSessionHttp = (options: SessionHttpOptions) =>
  Layer.effect(SessionHttp, makeSessionHttp(options));
