import {
  sessionWorkspaceFromClaims,
  type AccessClaims,
  type AccessTokenVerifier,
} from "@store/auth";
import { unauthenticatedWorkspace, type WorkspaceSnapshot } from "@store/contracts";
import { failureLabel } from "@store/contracts/diagnostics";
import * as Effect from "effect/Effect";

export const authenticateToken = (
  verify: AccessTokenVerifier,
  token: string | null | undefined,
): Effect.Effect<AccessClaims | null> =>
  token
    ? verify(token).pipe(
        Effect.tapError((error) =>
          Effect.logWarning("Access token verification failed").pipe(
            Effect.annotateLogs({ reason: failureLabel(error) }),
          ),
        ),
        Effect.orElseSucceed(() => null),
      )
    : Effect.succeed(null);

export const workspaceSnapshotOf = (claims: AccessClaims | null): WorkspaceSnapshot =>
  claims === null
    ? unauthenticatedWorkspace({ isOnline: true })
    : sessionWorkspaceFromClaims(claims);
