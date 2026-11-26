import { Html } from "@effect/ui/html";
import { permits } from "@store/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { routePermission } from "@/components/staff/access";
import { AppRoute } from "@/routes";
import { RouteForbidden } from "@/shell/RouteForbidden";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

export const StaffRouteGuard = Html.component({
  name: "StaffRouteGuard",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  slots: ["content"],
  reads: { status: WorkspaceStatus },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const staff = Option.getOrElse(h.reads.status.staff, () => ({ _tag: "disabled" }) as const);
    return permits(staff, routePermission(AppRoute.printPath(h.props.route)))
      ? h.slots.content
      : RouteForbidden(h, staff._tag === "unlocked" ? staff.actor.role : null);
  },
});
