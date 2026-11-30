import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { StaffState } from "@store/contracts";
import { ReplicaUnavailableReason, SyncHealth } from "@store/contracts/replica";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { fromWorkspace } from "@/workspace/fromWorkspace";

const WorkspaceStatusMessage = UiSchema.TaggedEnum({
  ChangedSync: { sync: SyncHealth },
  ChangedUnavailable: { unavailable: Schema.Option(ReplicaUnavailableReason) },
  ChangedStaff: { staff: StaffState },
  ChangedStorageFull: { full: Schema.Boolean },
});

export const WorkspaceStatus = Html.component({
  name: "WorkspaceStatus",
  model: Schema.Struct({
    sync: SyncHealth,
    unavailable: Schema.Option(ReplicaUnavailableReason),
    staff: Schema.Option(StaffState),
    storageFull: Schema.Boolean,
  }),
  message: WorkspaceStatusMessage,
  shares: ({ model: { sync, unavailable, staff, storageFull } }) => ({
    sync,
    unavailable,
    staff,
    storageFull,
  }),
}).make({
  init: () => ({
    sync: { _tag: "running" },
    unavailable: Option.none(),
    staff: Option.none(),
    storageFull: false,
  }),
  update: ($, message) =>
    WorkspaceStatusMessage.match(message, {
      ChangedSync: ({ sync }) => $.evolve({ sync }),
      ChangedUnavailable: ({ unavailable }) => $.evolve({ unavailable }),
      ChangedStaff: ({ staff }) => $.evolve({ staff: Option.some(staff) }),
      ChangedStorageFull: ({ full }) => $.evolve({ storageFull: full }),
    }),
  subscriptions: () => [
    Subscription.make(
      "sync",
      fromWorkspace((workspace) => workspace.health).pipe(
        Stream.map((sync) => WorkspaceStatusMessage.ChangedSync({ sync })),
      ),
    ),
    Subscription.make(
      "unavailable",
      fromWorkspace((workspace) => workspace.unavailable).pipe(
        Stream.map((unavailable) => WorkspaceStatusMessage.ChangedUnavailable({ unavailable })),
      ),
    ),
    Subscription.make(
      "staff",
      fromWorkspace((workspace) => workspace.staffState).pipe(
        Stream.map((staff) => WorkspaceStatusMessage.ChangedStaff({ staff })),
      ),
    ),
    Subscription.make(
      "storage-full",
      fromWorkspace((workspace) => workspace.storageFull).pipe(
        Stream.map((full) => WorkspaceStatusMessage.ChangedStorageFull({ full })),
      ),
    ),
  ],
});
