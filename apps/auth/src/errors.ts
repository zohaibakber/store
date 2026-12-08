import type { EmailDeliveryError, JwtError, PasswordHashError } from "@store/auth";
import { failureLabel } from "@store/contracts/diagnostics";
import { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import { SqlError } from "effect/sql/SqlError";

import type { EphemeralStoreError } from "./ephemeral";
import { AuthRefusal } from "./failures";
import type { GoogleOAuthError } from "./google";
import type { AuthRepositoryError } from "./repository";

export class AuthCryptoError extends Schema.TaggedError<AuthCryptoError>()("AuthCryptoError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export const storageFailureMessage = (cause: unknown): string => {
  if (cause instanceof EffectDrizzleQueryError) {
    return `${storageFailureMessage(cause.cause)} in ${cause.query}`;
  }
  if (Predicate.isString(cause)) return cause;
  return cause instanceof SqlError
    ? `${failureLabel(cause)}: ${cause.message}`
    : failureLabel(cause);
};

export type InfrastructureFailure =
  | AuthRepositoryError
  | EphemeralStoreError
  | AuthCryptoError
  | EmailDeliveryError
  | PasswordHashError
  | GoogleOAuthError
  | JwtError;

export const infrastructureDiagnostics = (failure: InfrastructureFailure) => {
  switch (failure._tag) {
    case "AuthRepositoryError":
    case "EphemeralStoreError":
      return {
        tag: failure._tag,
        operation: failure.operation,
        message: storageFailureMessage(failure.cause),
      };
    case "AuthCryptoError":
      return { tag: failure._tag, operation: failure.operation, message: String(failure.cause) };
    case "EmailDeliveryError":
    case "PasswordHashError":
    case "GoogleOAuthError":
    case "JwtError":
      return { tag: failure._tag, message: failure.message };
  }
};

const INFRASTRUCTURE_TAGS = [
  "AuthRepositoryError",
  "EphemeralStoreError",
  "AuthCryptoError",
  "EmailDeliveryError",
  "PasswordHashError",
  "GoogleOAuthError",
  "JwtError",
] as const;

export const unavailableOnInfrastructureFailure = <A, R>(
  effect: Effect.Effect<A, AuthRefusal | InfrastructureFailure, R>,
): Effect.Effect<A, AuthRefusal, R> =>
  Effect.catchTag(effect, INFRASTRUCTURE_TAGS, (failure) =>
    Effect.logError("auth.infrastructure").pipe(
      Effect.annotateLogs(infrastructureDiagnostics(failure)),
      Effect.andThen(Effect.fail(new AuthRefusal({ reason: "Unavailable" }))),
    ),
  );
