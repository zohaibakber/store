import { StaffState } from "@store/contracts";
import * as Duration from "effect/Duration";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LockStaff } from "@/workspace/StaffCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const IDLE_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

const IdleLockMessage = UiSchema.TaggedEnum({
  ChangedStaff: { staff: Schema.Option(StaffState) },
  ElapsedIdle: {},
});

const minutesOf = (staff: Option.Option<StaffState>): number | null =>
  Option.match(staff, {
    onNone: () => null,
    onSome: (state) => (state._tag === "unlocked" ? state.autoLockMinutes : null),
  });

const idleAfter = (minutes: number) =>
  Stream.mergeAll(
    IDLE_EVENTS.map((type) =>
      Stream.fromEventListener(window, type, { capture: true, passive: true }),
    ),
    { concurrency: "unbounded" },
  ).pipe(
    Stream.throttle({ cost: () => 1, duration: "1 second", units: 1, strategy: "enforce" }),
    Stream.prepend([undefined]),
    Stream.debounce(Duration.minutes(minutes)),
    Stream.map(() => IdleLockMessage.ElapsedIdle()),
  );

export const IdleLock = Html.component({
  name: "IdleLock",
  model: Schema.Struct({ minutes: Schema.NullOr(Schema.Number) }),
  message: IdleLockMessage,
  reads: {
    status: {
      provider: WorkspaceStatus,
      onChange: ({ staff }) => IdleLockMessage.ChangedStaff({ staff }),
    },
  },
}).make({
  init: () => ({ minutes: null }),
  update: ($, message) =>
    IdleLockMessage.match(message, {
      ChangedStaff: ({ staff }) => $.evolve({ minutes: minutesOf(staff) }),
      ElapsedIdle: () => $.run(LockStaff.make()),
    }),
  subscriptions: ({ model }) => [
    model.minutes !== null && Subscription.make(`idle-${model.minutes}`, idleAfter(model.minutes)),
  ],
  view: (h) => h.span.class("hidden"),
});
