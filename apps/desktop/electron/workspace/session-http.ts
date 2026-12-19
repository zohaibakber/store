import {
  AuthHttpApi,
  type TokenSet,
  authHttpErrorStatus,
  sessionEndingCodes,
  type AuthHttpError,
  type AuthOrganizationMembership,
  type IssuedSession,
  type RefreshedSession,
  type RefreshInput,
  type UpdateOrganizationInput,
} from "@store/auth";
import type {
  AuthenticatedWorkspaceSnapshot,
  OrganizationId,
  UserId,
  WorkspaceSnapshot,
} from "@store/contracts";
import { isAuthStatus } from "@store/contracts/http-errors";
import { WorkspaceHttpApi } from "@store/contracts/workspace-api";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FiberMap from "effect/FiberMap";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";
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

export class RequestError extends Schema.TaggedError<RequestError>()("RequestError", {
  message: Schema.String,
  status: Schema.Number,
  code: Schema.optionalKey(Schema.String),
  refresh: Schema.optionalKey(Schema.Literals(["failed", "succeeded"])),
}) {}

type UnrefreshedTokenSet = TokenSet & { readonly workspace?: undefined };

type SessionAccess = RefreshedSession | UnrefreshedTokenSet | null;

const refreshedTokens = (refreshed: TokenSet): TokenSet =>
  Struct.pick(refreshed, ["accessToken", "accessExpiresAt", "refreshToken", "refreshExpiresAt"]);

const refreshInput = (tokens: TokenSet): RefreshInput => ({
  refreshToken: Redacted.make(tokens.refreshToken),
});

const decodeRequestFailure = Schema.decodeUnknownOption(RequestFailure);

const requestErrorFromPayload = (payload: Schema.Json | null, status: number): RequestError => {
  const failure = decodeRequestFailure(payload).pipe(Option.getOrNull);
  const nested = failure?.error;
  const message =
    failure?.message ??
    (Predicate.isString(nested) ? nested : nested?.message) ??
    `Request failed (${status})`;
  const code = nested !== undefined && !Predicate.isString(nested) ? nested.code : undefined;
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
  const unreachable = error.reason._tag === "TransportError";
  return Effect.succeed(
    new RequestError({
      message: unreachable ? "Could not reach the server." : "The request could not be sent.",
      status: 0,
      code: unreachable ? NETWORK_ERROR : "INVALID_REQUEST",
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

const normalizeApiBaseUrl = (baseUrl: string) =>
  baseUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

const normalizeAuthBaseUrl = (baseUrl: string) => baseUrl.replace(/\/$/, "");

interface SessionHttpOptions {
  readonly apiBaseUrl: string;
  readonly authBaseUrl: string;
  readonly onRefreshed: (refreshed: RefreshedSession, tokens: TokenSet) => Effect.Effect<void>;
  readonly onRejected: Effect.Effect<void>;
}

export class SessionHttp extends Context.Service<
  SessionHttp,
  {
    readonly tokens: Effect.Effect<TokenSet | null>;
    readonly setTokens: (tokens: TokenSet | null) => Effect.Effect<void>;
    readonly adopt: (issued: IssuedSession) => Effect.Effect<WorkspaceSnapshot, RequestError>;
    readonly ensureFreshAccess: (force?: boolean) => Effect.Effect<SessionAccess, RequestError>;
    readonly renewAccess: Effect.Effect<RefreshedSession | null, RequestError>;
    readonly settled: Effect.Effect<void>;
    readonly workspace: Effect.Effect<WorkspaceSnapshot, RequestError>;
    readonly updateOrganization: (
      input: UpdateOrganizationInput,
    ) => Effect.Effect<AuthOrganizationMembership, RequestError>;
    readonly logout: (tokens: TokenSet | null) => Effect.Effect<void, RequestError>;
  }
>()("@store/desktop/SessionHttp") {
  static readonly layer = (options: SessionHttpOptions) =>
    Layer.effect(SessionHttp, makeSessionHttp(options));
}

interface Principal {
  readonly user: UserId;
  readonly organization: OrganizationId | null;
}

interface SessionState {
  readonly owner: number;
  readonly principal: Principal | undefined;
  readonly tokens: TokenSet | null;
}

type Grant = Pick<SessionState, "owner" | "tokens">;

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
  const flights = yield* FiberMap.make<number, RefreshedSession | null, RequestError>();
  const apiBaseUrl = normalizeApiBaseUrl(options.apiBaseUrl);
  const authBaseUrl = normalizeAuthBaseUrl(options.authBaseUrl);
  const state = yield* SynchronizedRef.make<SessionState>({
    owner: 0,
    principal: undefined,
    tokens: null,
  });

  const sessionApi = yield* HttpApiClient.group(AuthHttpApi, {
    group: "session",
    httpClient: base,
    baseUrl: authBaseUrl,
  });

  const tokens = Effect.map(SynchronizedRef.get(state), (current) => current.tokens);

  const rotate = Effect.fn("SessionHttp.rotate")(function* (owner: number, granted: TokenSet) {
    const refreshed = yield* sessionApi.refresh({ payload: refreshInput(granted) }).pipe(
      Effect.timeoutOrElse({
        duration: REFRESH_TIMEOUT,
        orElse: () => Effect.fail(refreshTimedOut()),
      }),
      Effect.catchTag("Unauthenticated", (failure) =>
        sessionEndingCodes.has(failure.error.code) ? Effect.succeed(null) : Effect.fail(failure),
      ),
      asRequestError,
      Effect.mapError((error) => withRefresh(error, "failed")),
    );

    return yield* SynchronizedRef.modifyEffect(
      state,
      (current): Effect.Effect<readonly [RefreshedSession | null, SessionState]> => {
        if (current.owner !== owner) return Effect.succeed([null, current] as const);
        if (refreshed === null) {
          return Effect.as(options.onRejected, [
            null,
            { owner, principal: undefined, tokens: null },
          ] as const);
        }
        const principal = principalOf(refreshed.workspace);
        const continues =
          current.principal === undefined || samePrincipal(current.principal, principal);
        const next = {
          owner: continues ? owner : owner + 1,
          principal,
          tokens: refreshedTokens(refreshed),
        };
        return Effect.as(options.onRefreshed(refreshed, next.tokens), [refreshed, next] as const);
      },
    );
  });

  const refresh = Effect.fnUntraced(function* (grant: Grant) {
    const flight = yield* SynchronizedRef.modifyEffect(
      state,
      Effect.fnUntraced(function* (current) {
        if (
          current.owner !== grant.owner ||
          current.tokens === null ||
          current.tokens !== grant.tokens
        ) {
          return [undefined, current] as const;
        }
        const running = yield* FiberMap.get(flights, current.owner);
        const fiber = Option.isSome(running)
          ? running.value
          : yield* FiberMap.run(flights, current.owner, rotate(current.owner, current.tokens), {
              startImmediately: false,
            });
        return [fiber, current] as const;
      }),
    );
    if (flight === undefined) return null;
    const exit = yield* Fiber.await(flight);
    if (
      Exit.isFailure(exit) &&
      Cause.hasInterruptsOnly(exit.cause) &&
      (yield* SynchronizedRef.get(state)).owner !== grant.owner
    )
      return null;
    return yield* exit;
  });

  const ensureFreshAccess = Effect.fnUntraced(function* (
    force = false,
  ): Effect.fn.Return<SessionAccess, RequestError> {
    const now = yield* Clock.currentTimeMillis;
    const current = yield* SynchronizedRef.get(state);
    if (
      current.tokens === null ||
      (!force && current.tokens.accessExpiresAt > now + ACCESS_TOKEN_REFRESH_SKEW_MS)
    ) {
      return current.tokens;
    }
    return yield* refresh(current);
  });

  const settled = Effect.ignore(FiberMap.awaitEmpty(flights));
  const renewAccess = settled.pipe(
    Effect.andThen(SynchronizedRef.get(state)),
    Effect.flatMap(refresh),
  );

  const replaceTokens = (next: TokenSet | null, principal: Principal | undefined) =>
    SynchronizedRef.getAndUpdate(state, (current) => ({
      owner: current.owner + 1,
      principal,
      tokens: next,
    })).pipe(Effect.flatMap(({ owner }) => FiberMap.remove(flights, owner)));

  const setTokens = (next: TokenSet | null) => replaceTokens(next, undefined);

  const currentGrant = SynchronizedRef.get(state);

  const rotatedFrom = (grant: Grant, current: Grant) =>
    current.tokens !== null && current.tokens.accessToken !== grant.tokens?.accessToken;

  const authorize = Effect.andThen(ensureFreshAccess(), currentGrant);

  const replayAccess = Effect.fnUntraced(function* (
    grant: Grant,
  ): Effect.fn.Return<TokenSet | null, RequestError> {
    const current = yield* currentGrant;
    if (current.owner !== grant.owner || current.tokens === null) return null;
    if (!rotatedFrom(grant, current)) yield* refresh(grant);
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

  const getWorkspace = yield* HttpApiClient.endpoint(WorkspaceHttpApi, {
    group: "auth",
    endpoint: "session",
    httpClient: http,
    baseUrl: apiBaseUrl,
  });

  const workspace = Effect.gen(function* () {
    const start = yield* currentGrant;
    const response = yield* getWorkspace({}).pipe(asRequestError, Effect.result);
    return yield* SynchronizedRef.modifyEffect(
      state,
      (current): Effect.Effect<readonly [WorkspaceSnapshot, SessionState], RequestError> => {
        if (current.owner !== start.owner) return Effect.fail(superseded());
        if (Result.isFailure(response)) {
          const error = response.failure;
          return Effect.fail(
            isAuthStatus(error.status) && error.refresh === undefined && rotatedFrom(start, current)
              ? withRefresh(error, "succeeded")
              : error,
          );
        }
        if (start.tokens !== null && current.tokens === null) return Effect.fail(superseded());
        const snapshot = response.success;
        const next =
          snapshot.status === "authenticated" && current.principal === undefined
            ? { ...current, principal: principalOf(snapshot) }
            : current;
        return Effect.succeed([snapshot, next] as const);
      },
    );
  }).pipe(Effect.withSpan("SessionHttp.workspace"));

  const adopt = (issued: IssuedSession) => {
    const granted = refreshedTokens(issued);
    return issued.workspace === undefined
      ? Effect.andThen(setTokens(granted), workspace)
      : Effect.as(replaceTokens(granted, principalOf(issued.workspace)), issued.workspace);
  };

  const organizationApi = yield* HttpApiClient.group(AuthHttpApi, {
    group: "organization",
    httpClient: http,
    baseUrl: authBaseUrl,
  });

  return SessionHttp.of({
    tokens,
    setTokens,
    adopt,
    ensureFreshAccess,
    renewAccess,
    settled,
    workspace,
    updateOrganization: (payload) => asRequestError(organizationApi.update({ payload })),
    logout: (granted) =>
      granted === null
        ? Effect.void
        : asRequestError(sessionApi.logout({ payload: refreshInput(granted) })).pipe(Effect.asVoid),
  });
});
