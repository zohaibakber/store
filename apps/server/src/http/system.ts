import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApiSecurity from "effect/http-api/HttpApiSecurity";
import * as Redacted from "effect/Redacted";

import { AccessTokens } from "../auth/access-tokens";
import { authenticateToken, workspaceSnapshotOf } from "../auth/session";
import { StoreApi } from "./api";

export const SystemHandlers = HttpApiBuilder.group(StoreApi, "system", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ ok: true })),
);

export const AuthHandlers = HttpApiBuilder.group(
  StoreApi,
  "auth",
  Effect.fn("AuthHandlers.make")(function* (handlers) {
    const { verify } = yield* AccessTokens;
    const session = Effect.fn("AuthHandlers.session")(function* () {
      const credential = yield* HttpApiBuilder.securityDecode(HttpApiSecurity.bearer);
      return workspaceSnapshotOf(yield* authenticateToken(verify, Redacted.value(credential)));
    });
    return handlers.handle("session", session);
  }),
);
