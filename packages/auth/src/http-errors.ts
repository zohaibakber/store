import { publicErrorSchema } from "@store/contracts/http-errors";
import * as Schema from "effect/Schema";

const statusByTag = {
  BadRequest: 400,
  Unauthenticated: 401,
  Forbidden: 403,
  NotFound: 404,
  Conflict: 409,
  UnsupportedMediaType: 415,
  TooManyRequests: 429,
  ServiceUnavailable: 503,
} as const;

type AuthHttpErrorTag = keyof typeof statusByTag;

export const AuthErrorCode = Schema.Literals([
  "INVALID_REFRESH_TOKEN",
  "REFRESH_REUSE_DETECTED",
  "REFRESH_EXPIRED",
  "ACCOUNT_NOT_FOUND",
  "UNAUTHENTICATED",
  "SESSION_REVOKED",
  "INVALID_EMAIL",
  "INVALID_CREDENTIALS",
  "INVALID_OTP",
  "ACCOUNT_EXISTS",
  "PASSWORD_ACCOUNT_EXISTS",
  "GOOGLE_MAILBOX_UNPROVEN",
  "GOOGLE_ACCOUNT_LINKED",
  "INVALID_REDIRECT",
  "INVALID_OAUTH_STATE",
  "INVALID_GOOGLE_IDENTITY",
  "INVALID_AUTHORIZATION_CODE",
  "INVALID_CODE_VERIFIER",
  "INVALID_OAUTH_CLIENT",
  "ORGANIZATION_NOT_FOUND",
  "AUTH_UNAVAILABLE",
  "RATE_LIMITED",
  "INSUFFICIENT_ROLE",
  "INVALID_REQUEST",
  "NOT_FOUND",
  "INTERNAL_SERVER_ERROR",
]);
export type AuthErrorCode = typeof AuthErrorCode.Type;

const authError = <const Tag extends AuthHttpErrorTag>(tag: Tag) =>
  publicErrorSchema(tag, statusByTag[tag]);

export const AuthBadRequest = authError("BadRequest");
export type AuthBadRequest = typeof AuthBadRequest.Type;

export const AuthUnauthenticated = authError("Unauthenticated");
export type AuthUnauthenticated = typeof AuthUnauthenticated.Type;

export const AuthForbidden = authError("Forbidden");
export type AuthForbidden = typeof AuthForbidden.Type;

export const AuthNotFound = authError("NotFound");
export type AuthNotFound = typeof AuthNotFound.Type;

export const AuthConflict = authError("Conflict");
export type AuthConflict = typeof AuthConflict.Type;

export const AuthUnsupportedMediaType = authError("UnsupportedMediaType");
export type AuthUnsupportedMediaType = typeof AuthUnsupportedMediaType.Type;

export const AuthTooManyRequests = authError("TooManyRequests");
export type AuthTooManyRequests = typeof AuthTooManyRequests.Type;

export const AuthServiceUnavailable = authError("ServiceUnavailable");
export type AuthServiceUnavailable = typeof AuthServiceUnavailable.Type;

export const AuthHttpErrors = [
  AuthBadRequest,
  AuthUnauthenticated,
  AuthForbidden,
  AuthNotFound,
  AuthConflict,
  AuthUnsupportedMediaType,
  AuthTooManyRequests,
  AuthServiceUnavailable,
] as const;

export type AuthHttpError = (typeof AuthHttpErrors)[number]["Type"];

export const authHttpErrorStatus = (tag: AuthHttpError["_tag"]): number => statusByTag[tag];

const SESSION_ENDING_CODES: ReadonlyArray<AuthErrorCode> = [
  "INVALID_REFRESH_TOKEN",
  "REFRESH_REUSE_DETECTED",
  "REFRESH_EXPIRED",
  "SESSION_REVOKED",
  "ACCOUNT_NOT_FOUND",
  "UNAUTHENTICATED",
];

export const sessionEndingCodes: ReadonlySet<string> = new Set(SESSION_ENDING_CODES);
