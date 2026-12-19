import {
  AuthBadRequest,
  type AuthErrorCode,
  AuthHttpApi,
  Authorization,
  AuthServiceUnavailable,
  AuthTooManyRequests,
  AuthUnauthenticated,
  authHttpErrorStatus,
  CallerRateLimit,
  CurrentAccessToken,
  MalformedRequest,
  presentedCredential,
  publicJwks,
  type JwtKeyRing,
} from "@store/auth";
import { causeDiagnostics } from "@store/contracts/diagnostics";
import { RuntimeContext } from "alchemy";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerError from "effect/http/HttpServerError";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { unavailableOnInfrastructureFailure, type InfrastructureFailure } from "./errors";
import { authFailureWire, authHttpError, AuthRefusal } from "./failures";
import { GoogleIdentity } from "./google-identity";
import { OAuthState } from "./identifiers";
import { addressBucket, AUTH_RATE_LIMIT_PERIOD_SECONDS, AuthLimiter } from "./limits";
import { Login } from "./login";
import { googleOAuthAppResponse, oauthCallbackErrorResponse } from "./oauth-callback-page";
import { Organizations } from "./organization-ops";
import { Sessions } from "./session-ops";

const retryAfterRateLimit = HttpEffect.appendPreResponseHandler((_request, response) =>
  Effect.succeed(
    HttpServerResponse.setHeader(response, "retry-after", String(AUTH_RATE_LIMIT_PERIOD_SECONDS)),
  ),
);

const publicBody = (code: AuthErrorCode, message: string) => ({ error: { code, message } });

const fromAuth = <A, R>(effect: Effect.Effect<A, AuthRefusal | InfrastructureFailure, R>) =>
  unavailableOnInfrastructureFailure(effect).pipe(
    Effect.tapError((failure) =>
      authFailureWire(failure).kind === "TooManyRequests" ? retryAfterRateLimit : Effect.void,
    ),
    Effect.mapError(authHttpError),
  );

const admitCallerAddress = (limiter: AuthLimiter["Service"]) =>
  Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) => {
    const address = request.headers["cf-connecting-ip"];
    return address === undefined
      ? Effect.void
      : limiter.admit("sixtyPerMinute", `address:${addressBucket(address)}`, "request");
  });

const unauthenticatedWire = authFailureWire(new AuthRefusal({ reason: "Unauthenticated" }));
const unauthenticatedRequest = AuthUnauthenticated.make(
  publicBody(unauthenticatedWire.code, unauthenticatedWire.message),
);

const AuthorizationLive = Layer.succeed(
  Authorization,
  Authorization.of({
    bearer: Effect.fn("AuthAuthorization.bearer")(function* (httpEffect, { credential }) {
      const token = presentedCredential(credential);
      if (Option.isNone(token)) {
        return yield* Effect.fail(unauthenticatedRequest);
      }
      return yield* Effect.provideService(httpEffect, CurrentAccessToken, token.value);
    }),
  }),
);

const malformedRequest = AuthBadRequest.make(
  publicBody("INVALID_REQUEST", "The request is not valid. Check what you entered and try again."),
);

const rateLimitError = (failure: AuthRefusal) => {
  const { kind, code, message } = authFailureWire(failure);
  if (kind === "TooManyRequests") {
    return AuthTooManyRequests.make(publicBody(code, message));
  }
  const unavailable = authFailureWire(new AuthRefusal({ reason: "Unavailable" }));
  return AuthServiceUnavailable.make(publicBody(unavailable.code, unavailable.message));
};

const CallerRateLimitLive = Layer.effect(
  CallerRateLimit,
  Effect.gen(function* () {
    const limiter = yield* AuthLimiter;
    const runtimeContext = yield* RuntimeContext;
    return CallerRateLimit.of(
      Effect.fn("AuthCallerRateLimit.apply")(function* (httpEffect) {
        yield* admitCallerAddress(limiter).pipe(
          Effect.provideService(RuntimeContext, runtimeContext),
          Effect.tapError((failure) =>
            authFailureWire(failure).kind === "TooManyRequests" ? retryAfterRateLimit : Effect.void,
          ),
          Effect.mapError(rateLimitError),
        );
        return yield* httpEffect;
      }),
    );
  }),
);

const MalformedRequestLive = HttpApiMiddleware.layerSchemaErrorTransform(
  MalformedRequest,
  (error, { endpoint }) => {
    switch (error.kind) {
      case "Params":
      case "Headers":
      case "Query":
      case "Payload":
        return Effect.logWarning("auth.malformed_request").pipe(
          Effect.annotateLogs({ endpoint: endpoint.identifier, part: error.kind }),
          Effect.andThen(Effect.fail(malformedRequest)),
        );
      case "Body":
      case "ResponseHeaders":
        return Effect.fail(error);
      default: {
        const _exhaustive: never = error.kind;
        return _exhaustive;
      }
    }
  },
);

const systemHandlers = (keys: JwtKeyRing) => {
  const jwks = publicJwks(keys);
  return HttpApiBuilder.group(AuthHttpApi, "system", (handlers) =>
    handlers
      .handle("landing", () => Effect.succeed({ ok: true as const }))
      .handle("health", () => Effect.succeed({ ok: true as const }))
      .handle("jwks", () => Effect.succeed(jwks)),
  );
};

const SessionHandlers = HttpApiBuilder.group(
  AuthHttpApi,
  "session",
  Effect.fn("AuthSessionHandlers.make")(function* (handlers) {
    const login = yield* Login;
    const google = yield* GoogleIdentity;
    const sessions = yield* Sessions;

    return handlers
      .handle(
        "identify",
        Effect.fn("AuthSessionHandlers.identify")(({ payload }) =>
          fromAuth(login.identify(payload)),
        ),
      )
      .handle(
        "signInPassword",
        Effect.fn("AuthSessionHandlers.signInPassword")(({ payload }) =>
          fromAuth(login.authenticate(payload)),
        ),
      )
      .handle(
        "signInOtp",
        Effect.fn("AuthSessionHandlers.signInOtp")(({ payload }) =>
          fromAuth(login.authenticate(payload)),
        ),
      )
      .handle(
        "signUpPassword",
        Effect.fn("AuthSessionHandlers.signUpPassword")(({ payload }) =>
          fromAuth(login.authenticate(payload)),
        ),
      )
      .handle(
        "googleStart",
        Effect.fn("AuthSessionHandlers.googleStart")(function* ({ payload }) {
          const url = yield* fromAuth(google.beginGoogle(payload));
          return { url: url.href };
        }),
      )
      .handle(
        "googleExchange",
        Effect.fn("AuthSessionHandlers.googleExchange")(({ payload }) =>
          fromAuth(google.exchangeGoogle(payload)),
        ),
      )
      .handle(
        "refresh",
        Effect.fn("AuthSessionHandlers.refresh")(({ payload }) =>
          fromAuth(sessions.refresh(payload.refreshToken)),
        ),
      )
      .handle(
        "logout",
        Effect.fn("AuthSessionHandlers.logout")(function* ({ payload }) {
          yield* fromAuth(sessions.signOut(payload.refreshToken));
          return { ok: true as const };
        }),
      );
  }),
);

const OrganizationHandlers = HttpApiBuilder.group(
  AuthHttpApi,
  "organization",
  Effect.fn("AuthOrganizationHandlers.make")(function* (handlers) {
    const organizations = yield* Organizations;

    return handlers.handle(
      "update",
      Effect.fn("AuthOrganizationHandlers.update")(function* ({ payload }) {
        const token = yield* CurrentAccessToken;
        return yield* fromAuth(organizations.update(token, payload));
      }),
    );
  }),
);

const CallbackParameter = Schema.optionalKey(
  Schema.Union([Schema.String, Schema.Array(Schema.String)]),
);

const GoogleCallbackParameters = Schema.Struct({
  error: CallbackParameter,
  code: CallbackParameter,
  state: CallbackParameter,
});

const firstValue = (value: string | ReadonlyArray<string> | undefined) =>
  Predicate.isString(value) ? value : value?.[0];

const callbackFailureResponse = (failure: AuthRefusal) => {
  const { kind, message } = authFailureWire(failure);
  return oauthCallbackErrorResponse(authHttpErrorStatus(kind), message);
};

const GoogleCallbackRoutes = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const limiter = yield* AuthLimiter;
    const google = yield* GoogleIdentity;

    yield* router.add(
      "GET",
      "/v1/oauth/google/callback",
      Effect.gen(function* () {
        const parameters = yield* HttpServerRequest.schemaSearchParams(
          GoogleCallbackParameters,
        ).pipe(Effect.orElseSucceed((): typeof GoogleCallbackParameters.Type => ({})));
        if (firstValue(parameters.error) === "access_denied") {
          return oauthCallbackErrorResponse(400, "Google sign-in was cancelled.");
        }
        const code = firstValue(parameters.code);
        const state = firstValue(parameters.state);
        if (!code || !state) {
          return oauthCallbackErrorResponse(400, "Google did not return an authorization code.");
        }
        return yield* unavailableOnInfrastructureFailure(
          admitCallerAddress(limiter).pipe(
            Effect.andThen(google.completeGoogle({ code, state: OAuthState.make(state) })),
          ),
        ).pipe(
          Effect.match({
            onFailure: callbackFailureResponse,
            onSuccess: (callback) => {
              const redirect = new URL(callback.redirectUri);
              redirect.searchParams.set("code", callback.code);
              return googleOAuthAppResponse(redirect);
            },
          }),
        );
      }),
    );
  }),
);

const NoStoreOnPost = HttpRouter.middleware(
  (httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, unknown, unknown>) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
      request.method === "POST"
        ? Effect.map(httpEffect, HttpServerResponse.setHeader("cache-control", "no-store"))
        : httpEffect,
    ),
  { global: true },
);

export const authRoutes = (configuration: { readonly keys: JwtKeyRing }) => {
  const ApiRoutes = HttpApiBuilder.layer(AuthHttpApi).pipe(
    Layer.provide(
      Layer.mergeAll(
        systemHandlers(configuration.keys),
        SessionHandlers,
        OrganizationHandlers,
      ).pipe(Layer.provide([AuthorizationLive, CallerRateLimitLive, MalformedRequestLive])),
    ),
  );
  return Layer.mergeAll(ApiRoutes, GoogleCallbackRoutes, NoStoreOnPost);
};

export const recoverUnexpected = <E, R>(
  effect: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  effect.pipe(
    Effect.catchIf(
      (error) => HttpServerError.isHttpServerError(error) && error.reason._tag === "RouteNotFound",
      () =>
        Effect.succeed(
          HttpServerResponse.jsonUnsafe(publicBody("NOT_FOUND", "No such authentication route."), {
            status: 404,
          }),
        ),
    ),
    Effect.catchCause((cause) => {
      if (Cause.hasInterrupts(cause)) return Effect.failCause(cause);
      return Effect.logError("auth.request_failed").pipe(
        Effect.annotateLogs(causeDiagnostics(cause)),
        Effect.as(
          HttpServerResponse.jsonUnsafe(
            publicBody("INTERNAL_SERVER_ERROR", "The authentication request could not be handled."),
            { status: 500 },
          ),
        ),
      );
    }),
  );
