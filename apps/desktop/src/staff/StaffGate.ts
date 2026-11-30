import { Command, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { StaffId, StaffState } from "@store/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { landingPath } from "@/components/staff/access";
import { AppRoute } from "@/routes";
import { LockScreen } from "@/staff/LockScreen";
import {
  RecoveryCode,
  StaffScreen,
  StaffScreenHeader,
  StaffScreenLoading,
  WRITTEN_DOWN,
} from "@/staff/StaffScreen";
import { Button } from "@/ui/Button";
import { fromWorkspace } from "@/workspace/fromWorkspace";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const StaffGateMessage = UiSchema.TaggedEnum({
  ChangedStaff: { staff: StaffState },
  CompletedArrival: { id: StaffId },
  RecoveredOwner: { recoveryCode: Schema.String },
  ClickedWrittenDown: {},
});

const staffChanges = fromWorkspace((workspace) => workspace.staffState);

export const StaffGate = Html.component({
  name: "StaffGate",
  model: Schema.Struct({
    recoveryCode: Schema.NullOr(Schema.String),
    settled: Schema.NullOr(StaffId),
    viaLock: Schema.Boolean,
    arriving: Schema.NullOr(StaffId),
  }),
  message: StaffGateMessage,
  slots: ["content"],
  reads: { status: WorkspaceStatus },
  restore: false,
}).make({
  init: () => ({ recoveryCode: null, settled: null, viaLock: false, arriving: null }),
  update: ($, message) =>
    StaffGateMessage.match(message, {
      ChangedStaff: ({ staff }) => {
        if (staff._tag === "locked") return $.evolve({ viaLock: true });
        if (staff._tag !== "unlocked") return $.model;
        const { actor } = staff;
        const changed = actor.id !== $.model.settled;
        if (!$.model.viaLock) return changed ? $.evolve({ settled: actor.id }) : $.model;
        if (!changed) return $.evolve({ viaLock: false });
        return $.evolve({ arriving: actor.id }).run(
          Router.push(
            AppRoute,
            landingPath(actor.role) === "/" ? AppRoute.Home() : AppRoute.NewInvoice(),
          ).pipe(Command.map(() => StaffGateMessage.CompletedArrival({ id: actor.id }))),
        );
      },
      CompletedArrival: ({ id }) =>
        $.model.arriving === id
          ? $.evolve({ settled: id, viaLock: false, arriving: null })
          : $.model,
      RecoveredOwner: ({ recoveryCode }) => $.evolve({ recoveryCode }),
      ClickedWrittenDown: () => $.evolve({ recoveryCode: null }),
    }),
  subscriptions: () => [
    Subscription.make(
      "staff",
      staffChanges.pipe(Stream.map((staff) => StaffGateMessage.ChangedStaff({ staff }))),
    ),
  ],
  view: (h, model) => {
    if (model.recoveryCode !== null) {
      return StaffScreen(h).children(
        StaffScreenHeader(h, {
          title: "The owner PIN is reset. Write down the new recovery code.",
        }),
        RecoveryCode(h, { key: "recovery-code", props: { code: model.recoveryCode } }),
        Button(h)
          .attr("type", "button")
          .on("click", StaffGateMessage.ClickedWrittenDown())
          .children(WRITTEN_DOWN),
      );
    }
    const staff = Option.getOrNull(h.reads.status.staff);
    if (staff === null || model.arriving !== null) return StaffScreenLoading(h);
    if (staff._tag === "locked") {
      return LockScreen(h, {
        key: "lock",
        props: { lastActorId: model.settled, staff: staff.staff },
        onEmit: {
          Recovered: ({ recoveryCode }) => StaffGateMessage.RecoveredOwner({ recoveryCode }),
        },
      });
    }
    return h.slots.content;
  },
});
