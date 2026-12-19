import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as Schema from "effect/Schema";

import { Authorization } from "./http-authorization";
import {
  AuthBadRequest,
  AuthHttpErrors,
  AuthServiceUnavailable,
  AuthTooManyRequests,
} from "./http-errors";
import { AuthJwks } from "./jwt";
import {
  AuthOrganizationMembership,
  BeginGoogleInput,
  ExchangeGoogleInput,
  GoogleAuthorization,
  IdentifyInput,
  IssuedSession,
  LoginRoute,
  OtpLoginCommand,
  PasswordLoginCommand,
  RefreshedSession,
  RefreshInput,
  RegisterPasswordCommand,
  SignOutInput,
  UpdateOrganizationInput,
} from "./model";

export class MalformedRequest extends HttpApiMiddleware.Service<MalformedRequest>()(
  "@store/auth/MalformedRequest",
  { error: AuthBadRequest },
) {}

export class CallerRateLimit extends HttpApiMiddleware.Service<CallerRateLimit>()(
  "@store/auth/CallerRateLimit",
  { error: [AuthTooManyRequests, AuthServiceUnavailable] },
) {}

const Health = Schema.Struct({ ok: Schema.Literal(true) });

const authSystemGroup = HttpApiGroup.make("system")
  .add(HttpApiEndpoint.get("landing", "/", { success: Health }))
  .add(HttpApiEndpoint.get("health", "/health", { success: Health }))
  .add(HttpApiEndpoint.get("jwks", "/.well-known/jwks.json", { success: AuthJwks }));

const authSessionGroup = HttpApiGroup.make("session")
  .add(
    HttpApiEndpoint.post("identify", "/identify", {
      payload: IdentifyInput,
      success: LoginRoute,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("signInPassword", "/sign-in/password", {
      payload: PasswordLoginCommand,
      success: IssuedSession,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("signInOtp", "/sign-in/otp", {
      payload: OtpLoginCommand,
      success: IssuedSession,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("signUpPassword", "/sign-up/password", {
      payload: RegisterPasswordCommand,
      success: IssuedSession,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("googleStart", "/oauth/google/start", {
      payload: BeginGoogleInput,
      success: GoogleAuthorization,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("googleExchange", "/oauth/google/exchange", {
      payload: ExchangeGoogleInput,
      success: IssuedSession,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("refresh", "/session/refresh", {
      payload: RefreshInput,
      success: RefreshedSession,
      error: AuthHttpErrors,
    }),
  )
  .add(
    HttpApiEndpoint.post("logout", "/session/logout", {
      payload: SignOutInput,
      success: Health,
      error: AuthHttpErrors,
    }),
  )
  .prefix("/v1")
  .middleware(CallerRateLimit);

const authOrganizationGroup = HttpApiGroup.make("organization")
  .add(
    HttpApiEndpoint.post("update", "/organization", {
      payload: UpdateOrganizationInput,
      success: AuthOrganizationMembership,
      error: AuthHttpErrors,
    }),
  )
  .prefix("/v1")
  .middleware(Authorization);

export const AuthHttpApi = HttpApi.make("AuthHttpApi")
  .add(authSystemGroup, authSessionGroup, authOrganizationGroup)
  .middleware(MalformedRequest);
