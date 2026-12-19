import type { AccessClaims } from "@store/auth";
import type { RuntimeContext } from "alchemy";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as HttpApiSecurity from "effect/http-api/HttpApiSecurity";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import type { Actor } from "../authority/engine";
import { Unauthenticated, unauthenticated } from "../http/errors";
import { AccessTokens } from "./access-tokens";
import { authenticateToken } from "./session";

interface CurrentOrganizationContext extends Actor {
  readonly role: AccessClaims["role"];
}

export class CurrentOrganization extends Context.Service<
  CurrentOrganization,
  CurrentOrganizationContext
>()("@store/server/CurrentOrganization") {}

const signInRequired = unauthenticated("UNAUTHENTICATED", "Sign in required.");

export class OrganizationAuth extends HttpApiMiddleware.Service<
  OrganizationAuth,
  { requires: RuntimeContext; provides: CurrentOrganization }
>()("@store/server/OrganizationAuth", {
  security: { bearer: HttpApiSecurity.bearer },
  error: Unauthenticated,
}) {
  static readonly layer = Layer.effect(
    OrganizationAuth,
    Effect.gen(function* () {
      const { verify } = yield* AccessTokens;

      const authenticate = Effect.fn("OrganizationAuth.authenticateCurrentOrganization")(function* (
        credential: Redacted.Redacted<string>,
      ) {
        const claims = yield* authenticateToken(verify, Redacted.value(credential));
        if (claims === null) {
          return yield* Effect.fail(signInRequired);
        }
        return {
          organizationId: claims.activeOrganizationId,
          userId: claims.subject,
          role: claims.role,
        } satisfies CurrentOrganizationContext;
      });

      return OrganizationAuth.of({
        bearer: Effect.fn("OrganizationAuth.bearer")(function* (httpEffect, { credential }) {
          const identity = yield* authenticate(credential);
          return yield* httpEffect.pipe(Effect.provideService(CurrentOrganization, identity));
        }),
      });
    }),
  );
}
