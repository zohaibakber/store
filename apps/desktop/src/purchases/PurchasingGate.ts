import type { Html } from "@effect/ui/html";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { purchasingBlockedByStaleReplica, staleReplicaRejection } from "@store/contracts";
import type { ReplicaSyncActivity } from "@store/contracts/replica";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { Icon } from "@/components/Icon";
import type { Workspace } from "@/host-access";
import { Alert, AlertDescription } from "@/ui/Alert";

export type PurchasingGate =
  | { readonly blocked: false }
  | { readonly blocked: true; readonly message: string };

const OPEN: PurchasingGate = { blocked: false };

const BLOCKED: PurchasingGate = { blocked: true, message: staleReplicaRejection(null).message };

export const purchasingGateOf = <E>(
  workspace: Workspace,
  activity: AsyncResult.AsyncResult<ReplicaSyncActivity, E>,
): PurchasingGate => {
  if (workspace._tag === "Local") return OPEN;
  const lowest = AsyncResult.value(activity).pipe(
    Option.flatMapNullishOr(
      ({ activity: { lowestActiveSchemaVersion } }) => lowestActiveSchemaVersion,
    ),
    Option.getOrUndefined,
  );
  return purchasingBlockedByStaleReplica(lowest) ? BLOCKED : OPEN;
};

export const PurchasingGateNotice = <M>(h: Html.H<M>, gate: PurchasingGate) =>
  gate.blocked
    ? Alert(h, { variant: "warning" }).children(
        Icon(h, Alert02Icon).attr("aria-hidden", "true"),
        AlertDescription(h).children(gate.message),
      )
    : null;
