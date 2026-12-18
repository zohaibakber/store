import { Delete02Icon, PencilEdit02Icon, UserAdd01Icon } from "@hugeicons/core-free-icons";
import {
  AssignableStaffRole,
  DEFAULT_AUTO_LOCK_MINUTES,
  MAX_AUTO_LOCK_MINUTES,
  MAX_STAFF_NAME_LENGTH,
  StaffEvent,
  StaffId,
  StaffMember,
  StaffRole,
  type StaffState,
} from "@store/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema, Validation } from "effect/ui";
import { Html } from "effect/ui/html";

import { FormField } from "@/components/FormField";
import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { StaffEventsTag } from "@/domain/ReplicaTags";
import { failureCopy, type InventoryFailure } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { formatInvoiceTime } from "@/lib/format-date";
import { StaffEvents } from "@/queries/StaffEvents";
import { ClockProvider } from "@/shell/ClockProvider";
import {
  EMPTY_SECRET,
  isPin,
  nameProblem,
  ownerFirst,
  PIN_HINT,
  Secret,
  staffRoleLabel,
} from "@/staff/access";
import { PinInput, RecoveryCode, WRITTEN_DOWN } from "@/staff/StaffScreen";
import { Alert, AlertDescription } from "@/ui/Alert";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/ui/Dialog";
import { Input } from "@/ui/Input";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import { Toast, ToastProvider } from "@/ui/Toast";
import { SaleDraftsProvider, SaleDraftsProviderMessage } from "@/workspace/SaleDraftsProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const isAssignableRole = Schema.is(AssignableStaffRole);

const ASSIGNABLE_ROLES = [
  { value: "cashier", label: "Cashier" },
  { value: "manager", label: "Manager" },
] as const;

const NAME_RULES = [
  [(name: string) => nameProblem(name) === null, (name: string) => nameProblem(name) ?? ""],
] as const;

const isBlank = (secret: Secret) => Redacted.value(secret) === "";

const PIN_MISMATCH = "The two PINs do not match.";

const staffValidation = (keepsPinWhenEmpty: boolean) =>
  Validation.make({
    name: { required: "Enter a name.", rules: NAME_RULES },
    pin: {
      value: Secret,
      required: keepsPinWhenEmpty ? undefined : PIN_HINT,
      rules: [[isPin, PIN_HINT]],
    },
    again: {
      value: Secret,
      required: (values) => !isBlank(values.pin) && PIN_MISMATCH,
      rules: [[(again, values) => Equal.equals(again, values.pin), PIN_MISMATCH]],
    },
  });

const NewStaffValidation = staffValidation(false);
const EditStaffValidation = staffValidation(true);

const DialogKind = Schema.Literals(["owner", "add", "edit"]);

const StaffFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedPin: { name: Schema.Literals(["pin", "again"]), value: Secret },
  RequestedOpenRole: {},
  RequestedCloseRole: {},
  PickedRole: { role: AssignableStaffRole },
  SubmittedStaff: {},
  RequestedCloseDialog: {},
  SucceededSetUpOwner: { recoveryCode: Secret },
  SucceededSaveMember: { name: Schema.String },
  FailedSaveMember: { message: Schema.String },
});

const StaffFormEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  IssuedRecoveryCode: { recoveryCode: Secret },
});

const failed = (failure: InventoryFailure) =>
  Effect.succeed(StaffFormMessage.FailedSaveMember({ message: failureCopy(failure) }));

class SetUpOwner extends Command.Service<SetUpOwner>()("staff/SetUpOwner", {
  args: { name: Schema.String, pin: Secret },
  success: StaffFormMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("SetUpOwner", input)).pipe(
            Effect.map(({ recoveryCode }) =>
              StaffFormMessage.SucceededSetUpOwner({ recoveryCode: Redacted.make(recoveryCode) }),
            ),
            Effect.catch(failed),
          ),
    ),
  );
}

class AddStaff extends Command.Service<AddStaff>()("staff/AddStaff", {
  args: { name: Schema.String, role: AssignableStaffRole, pin: Secret },
  success: StaffFormMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("AddStaff", input)).pipe(
            Effect.map(({ name }) => StaffFormMessage.SucceededSaveMember({ name })),
            Effect.catch(failed),
          ),
    ),
  );
}

class UpdateStaff extends Command.Service<UpdateStaff>()("staff/UpdateStaff", {
  args: {
    id: StaffId,
    name: Schema.String,
    role: StaffRole,
    pin: Schema.optional(Secret),
  },
  success: StaffFormMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ pin, ...rest }) =>
          command((store) =>
            store("UpdateStaff", pin === undefined ? rest : { ...rest, pin }),
          ).pipe(
            Effect.map(({ name }) => StaffFormMessage.SucceededSaveMember({ name })),
            Effect.catch(failed),
          ),
    ),
  );
}

const StaffFormNoDeps = Html.component({
  name: "StaffForm",
  props: Schema.Struct({ kind: DialogKind, member: Schema.NullOr(StaffMember) }),
  model: Schema.Struct({
    form: NewStaffValidation.State,
    role: AssignableStaffRole,
    roleOpen: Schema.Boolean,
    busy: Schema.Boolean,
    serverError: Schema.NullOr(Schema.String),
  }),
  message: StaffFormMessage,
  events: StaffFormEvents,
  restore: false,
}).make({
  init: ($) => ({
    form: NewStaffValidation.init({
      name: $.props.member?.name ?? "",
      pin: EMPTY_SECRET,
      again: EMPTY_SECRET,
    }),
    role:
      $.props.member === null || $.props.member.role === "owner" ? "cashier" : $.props.member.role,
    roleOpen: false,
    busy: false,
    serverError: null,
  }),
  update: ($, message) => {
    const validation = $.props.kind === "edit" ? EditStaffValidation : NewStaffValidation;
    return StaffFormMessage.match(message, {
      UpdatedName: ({ name }) =>
        $.model.busy
          ? $.model
          : $.evolve({
              serverError: null,
              form: (form) => validation.change(form, "name", name),
            }),
      UpdatedPin: ({ name, value }) =>
        $.model.busy
          ? $.model
          : $.evolve({
              serverError: null,
              form: (form) => validation.change(form, name, value),
            }),
      RequestedOpenRole: () => $.evolve({ roleOpen: true }),
      RequestedCloseRole: () => $.evolve({ roleOpen: false }),
      PickedRole: ({ role }) => $.evolve({ role, roleOpen: false }),
      SubmittedStaff: () => {
        const form = validation.submit($.model.form);
        const values = validation.validate(form).value;
        if ($.model.busy || Option.isNone(values)) return $.evolve({ form });
        const { name, pin } = values.value;
        const member = $.props.member;
        const next = $.evolve({ form, busy: true, serverError: null });
        if ($.props.kind === "owner") {
          return next.run(SetUpOwner.make({ name: name.trim(), pin }));
        }
        if (member === null) {
          return next.run(AddStaff.make({ name: name.trim(), role: $.model.role, pin }));
        }
        const change = {
          id: member.id,
          name: name.trim(),
          role: member.role === "owner" ? member.role : $.model.role,
        };
        return next.run(UpdateStaff.make(isBlank(pin) ? change : { ...change, pin }));
      },
      RequestedCloseDialog: () => $.emit(StaffFormEvents.RequestedClose()),
      SucceededSetUpOwner: ({ recoveryCode }) =>
        $.evolve({ busy: false }).emit(StaffFormEvents.IssuedRecoveryCode({ recoveryCode })),
      SucceededSaveMember: ({ name }) =>
        $.evolve({ busy: false })
          .send(
            ToastProvider,
            Toast.success({
              id: "staff-saved",
              title: $.props.member === null ? `${name} added` : `${name} updated`,
            }),
          )
          .emit(StaffFormEvents.RequestedClose()),
      FailedSaveMember: ({ message }) => $.evolve({ busy: false, serverError: message }),
    });
  },
  view: (h, model) => {
    const { kind, member } = h.props;
    const validation = kind === "edit" ? EditStaffValidation : NewStaffValidation;
    const { fields } = validation.validate(model.form);
    const submitted = model.form.submitted;
    const fieldError = (name: "name" | "pin" | "again") => {
      const field = fields[name];
      return field._tag === "Invalid" ? field.errors[0] : undefined;
    };
    const shown =
      (submitted
        ? (model.serverError ?? fieldError("name") ?? fieldError("pin") ?? fieldError("again"))
        : model.serverError) ?? undefined;
    const isOwner = member?.role === "owner";
    const pinLabel = kind === "edit" ? "New PIN" : "PIN";
    const pinHint = kind === "edit" ? `Leave empty to keep the current PIN. ${PIN_HINT}` : PIN_HINT;
    const title =
      kind === "owner"
        ? "Turn on staff PINs"
        : member === null
          ? "Add staff"
          : `Edit ${member.name}`;
    const formId = "staff-form";
    return Dialog(h, {
      key: "dialog",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => StaffFormMessage.RequestedCloseDialog(),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div(
          DialogPopup(h, dialog, {
            children: [
              DialogHeader(h).children(
                DialogTitle(h, dialog).children(title),
                kind === "owner" &&
                  DialogDescription(h, dialog).children(
                    "You become the owner. The app will ask for a PIN when it starts and after it has been left idle.",
                  ),
              ),
              DialogPanel(h).children(
                h.form
                  .attrs({ id: formId, novalidate: "" })
                  .class("flex flex-col gap-4")
                  .on("submit", StaffFormMessage.SubmittedStaff())
                  .children(
                    shown !== undefined &&
                      Alert(h, { variant: "error" })
                        .attr("data-testid", "staff-form-error")
                        .children(AlertDescription(h).children(shown)),
                    FormField(h, {
                      id: "staff-name",
                      label: "Name",
                      control: ({ control }) => [
                        Input(h, {
                          element: control(
                            h.input.attrs({
                              autocomplete: "off",
                              autofocus: "",
                              maxlength: String(MAX_STAFF_NAME_LENGTH),
                              name: "name",
                            }),
                          ),
                          props: { disabled: model.busy, value: model.form.values.name },
                          onUpdate: ({ value }) => StaffFormMessage.UpdatedName({ name: value }),
                        }),
                      ],
                    }),
                    kind !== "owner" &&
                      !isOwner &&
                      FormField(h, {
                        id: "staff-role",
                        label: "Role",
                        description:
                          "A cashier sells. A manager also manages stock and sees reports.",
                        control: ({ control }) => [
                          Select(h, {
                            key: "role",
                            props: {
                              id: "staff-role",
                              open: model.roleOpen,
                              value: model.role,
                              items: ASSIGNABLE_ROLES,
                            },
                            onEmit: {
                              RequestedOpen: () => StaffFormMessage.RequestedOpenRole(),
                              RequestedClose: () => StaffFormMessage.RequestedCloseRole(),
                              Picked: ({ value }) =>
                                isAssignableRole(value)
                                  ? StaffFormMessage.PickedRole({ role: value })
                                  : undefined,
                              Settled: () => undefined,
                            },
                            view: (select) =>
                              h.div(
                                control(SelectTrigger(h, select)),
                                SelectPopup(h, select, {
                                  children: ASSIGNABLE_ROLES.map((option) =>
                                    SelectItem(h, select, {
                                      value: option.value,
                                      children: [option.label],
                                    }),
                                  ),
                                }),
                              ),
                          }),
                        ],
                      }),
                    FormField(h, {
                      id: "staff-pin",
                      label: pinLabel,
                      description: pinHint,
                      control: ({ control }) => [
                        PinInput(h, {
                          element: control(h.input),
                          name: "pin",
                          value: model.form.values.pin,
                          disabled: model.busy,
                          onUpdate: (value) => StaffFormMessage.UpdatedPin({ name: "pin", value }),
                        }),
                      ],
                    }),
                    FormField(h, {
                      id: "staff-pin-again",
                      label: `${pinLabel} again`,
                      control: ({ control }) => [
                        PinInput(h, {
                          element: control(h.input),
                          name: "pinAgain",
                          value: model.form.values.again,
                          disabled: model.busy,
                          onUpdate: (value) =>
                            StaffFormMessage.UpdatedPin({ name: "again", value }),
                        }),
                      ],
                    }),
                  ),
              ),
              DialogFooter(h).children(
                Button(h, { element: dialog.close(h.button), variant: "ghost" }).children("Cancel"),
                Button(h, { loading: model.busy })
                  .attrs({ form: formId, type: "submit" })
                  .children(kind === "owner" ? "Turn on" : member === null ? "Add" : "Save"),
              ),
            ],
          }),
        ),
    });
  },
});

const StaffForm = StaffFormNoDeps.pipe(
  Component.provide([SetUpOwner.layer, AddStaff.layer, UpdateStaff.layer]),
);

const eventSentence = ({ actor, kind, subject }: StaffEvent): string => {
  const who = actor ?? "Someone";
  const whom = subject ?? "a staff member";
  switch (kind) {
    case "ownerSetUp":
      return `${who} turned on staff PINs and became the owner`;
    case "staffAdded":
      return `${who} added ${whom}`;
    case "staffUpdated":
      return `${who} changed the details of ${whom}`;
    case "pinChanged":
      return actor !== null && actor === subject
        ? `${who} changed their own PIN`
        : `${who} changed the PIN of ${whom}`;
    case "staffRemoved":
      return `${who} removed ${whom}`;
    case "ownerRecovered":
      return "The owner PIN was reset with the recovery code";
    case "recoveryCodeRenewed":
      return `${who} made a new recovery code`;
    case "autoLockChanged":
      return `${who} changed the idle lock time`;
    case "draftHandedOver":
      return `${who} took over a parked sale from ${whom}`;
    case "unlockThrottled":
      return `Too many wrong PIN attempts for ${whom}`;
    case "staffTurnedOff":
      return `${who} turned off staff PINs`;
  }
};

const newestFirst = (events: ReadonlyArray<StaffEvent>): ReadonlyArray<StaffEvent> =>
  Array.from(events).sort((a, b) => b.at - a.at || b.id - a.id);

const StaffActivityNoDeps = Html.component({
  name: "StaffActivity",
  model: Schema.Null,
  message: Schema.Never,
  reads: { clock: ClockProvider },
  queries: { events: { query: StaffEvents, args: () => ({}) } },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { events } = h.queries;
    const body = AsyncResult.match(events, {
      onFailure: ({ cause }) =>
        h.p.class("text-sm text-destructive-foreground").children(
          Option.match(Cause.findErrorOption(cause), {
            onNone: () => "Something went wrong. Try again.",
            onSome: (failure) => failure.message,
          }),
        ),
      onInitial: () => h.p.class("text-sm text-muted-foreground").children("Loading…"),
      onSuccess: ({ value }) =>
        value.length === 0
          ? h.p.class("text-sm text-muted-foreground").children("Nothing yet.")
          : h.ul
              .attr("data-testid", "staff-activity")
              .class("flex flex-col gap-2 text-sm")
              .children(
                newestFirst(value).map((event) =>
                  h.li
                    .key(String(event.id))
                    .class("flex items-baseline justify-between gap-4")
                    .children(
                      h.span.class("min-w-0").children(eventSentence(event)),
                      h.span
                        .class("shrink-0 text-xs text-muted-foreground tabular-nums")
                        .children(formatInvoiceTime(event.at, h.reads.clock.now)),
                    ),
                ),
              ),
    });
    return FrameCard(h, { title: "Recent activity", children: [body] });
  },
});

const StaffActivity = StaffActivityNoDeps.pipe(Component.provide(StaffEvents.layer));

const Target = Schema.Struct({ kind: DialogKind, memberId: Schema.NullOr(StaffId) });

const rosterOf = (staff: Option.Option<StaffState>): ReadonlyArray<StaffMember> => {
  const state = Option.getOrNull(staff);
  return state?._tag === "unlocked" ? state.staff : [];
};

const memberOf = (roster: ReadonlyArray<StaffMember>, id: StaffId | null) =>
  id === null ? null : (roster.find((member) => member.id === id) ?? null);

const StaffSettingsMessage = UiSchema.TaggedEnum({
  RequestedOwnerSetup: {},
  RequestedAddStaff: {},
  RequestedEditStaff: { id: StaffId },
  RequestedCloseDialog: {},
  ReceivedRecoveryCode: { recoveryCode: Secret },
  ClickedWrittenDown: {},
  ClickedRemove: { id: StaffId },
  RequestedCloseRemove: {},
  ConfirmedRemove: {},
  UpdatedAutoLock: { value: Schema.String },
  SubmittedAutoLock: {},
  ClickedRenew: {},
  RequestedCloseRenew: {},
  ConfirmedRenew: {},
  ClickedTurnOff: {},
  RequestedCloseTurnOff: {},
  ConfirmedTurnOff: {},
  SucceededRemoveStaff: { name: Schema.String },
  SucceededSetAutoLock: { minutes: Schema.Natural },
  SucceededRenewRecoveryCode: { recoveryCode: Secret },
  SucceededTurnOffStaff: {},
  FailedStaffCommand: { message: Schema.String },
});

const failedCommand = (failure: InventoryFailure) =>
  Effect.succeed(StaffSettingsMessage.FailedStaffCommand({ message: failureCopy(failure) }));

class RemoveStaff extends Command.Service<RemoveStaff>()("staff/RemoveStaff", {
  args: { id: StaffId, name: Schema.String },
  success: StaffSettingsMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ id, name }) =>
          command((store) => store("RemoveStaff", { id })).pipe(
            Effect.as(StaffSettingsMessage.SucceededRemoveStaff({ name })),
            Effect.catch(failedCommand),
          ),
    ),
  );
}

class SetAutoLock extends Command.Service<SetAutoLock>()("staff/SetAutoLock", {
  args: { minutes: Schema.Natural },
  success: StaffSettingsMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ minutes }) =>
          command((store) => store("SetAutoLock", { minutes })).pipe(
            Effect.as(StaffSettingsMessage.SucceededSetAutoLock({ minutes })),
            Effect.catch(failedCommand),
          ),
    ),
  );
}

class RenewRecoveryCode extends Command.Service<RenewRecoveryCode>()("staff/RenewRecoveryCode", {
  success: StaffSettingsMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        () =>
          command((store) => store("RenewRecoveryCode", undefined)).pipe(
            Effect.map(({ recoveryCode }) =>
              StaffSettingsMessage.SucceededRenewRecoveryCode({
                recoveryCode: Redacted.make(recoveryCode),
              }),
            ),
            Effect.catch(failedCommand),
          ),
    ),
  );
}

class TurnOffStaff extends Command.Service<TurnOffStaff>()("staff/TurnOffStaff", {
  success: StaffSettingsMessage,
  invalidates: () => [StaffEventsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        () =>
          command((store) => store("TurnOffStaff", undefined)).pipe(
            Effect.as(StaffSettingsMessage.SucceededTurnOffStaff()),
            Effect.catch(failedCommand),
          ),
    ),
  );
}

const confirmDialog = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly open: boolean;
    readonly title: string;
    readonly description: string;
    readonly action: string;
    readonly destructive?: boolean;
    readonly onClose: M;
    readonly onConfirm: M;
  },
) =>
  AlertDialog(h, {
    key: options.key,
    props: { open: options.open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => options.onClose,
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div(
        AlertDialogPopup(h, dialog, {
          children: [
            AlertDialogHeader(h).children(
              AlertDialogTitle(h, dialog).children(options.title),
              AlertDialogDescription(h, dialog).children(options.description),
            ),
            AlertDialogFooter(h).children(
              Button(h, { element: dialog.close(h.button), variant: "ghost" }).children("Cancel"),
              Button(h, { variant: options.destructive === true ? "destructive" : "default" })
                .on("click", options.onConfirm)
                .children(options.action),
            ),
          ],
        }),
      ),
  });

const lockMinutes = (draft: string) => (/^\d+$/u.test(draft) ? Number(draft) : Number.NaN);

const validMinutes = (minutes: number) =>
  Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_AUTO_LOCK_MINUTES;

export const StaffSettingsNoDeps = Html.component({
  name: "StaffSettings",
  model: Schema.Struct({
    recoveryCode: Schema.NullOr(Secret),
    dialog: Schema.NullOr(Target),
    removing: Schema.NullOr(StaffId),
    renewing: Schema.Boolean,
    turningOff: Schema.Boolean,
    busy: Schema.Literals(["idle", "renew", "turnOff", "lock"]),
    draft: Schema.NullOr(Schema.String),
  }),
  message: StaffSettingsMessage,
  reads: { status: WorkspaceStatus },
  restore: false,
}).make({
  init: () => ({
    recoveryCode: null,
    dialog: null,
    removing: null,
    renewing: false,
    turningOff: false,
    busy: "idle",
    draft: null,
  }),
  update: ($, message) => {
    const idle = $.evolve({ busy: "idle" });
    const minutes = (() => {
      const staff = Option.getOrNull($.reads.status.staff);
      return staff?._tag === "unlocked" ? staff.autoLockMinutes : DEFAULT_AUTO_LOCK_MINUTES;
    })();
    return StaffSettingsMessage.match(message, {
      RequestedOwnerSetup: () => $.evolve({ dialog: { kind: "owner", memberId: null } }),
      RequestedAddStaff: () => $.evolve({ dialog: { kind: "add", memberId: null } }),
      RequestedEditStaff: ({ id }) => $.evolve({ dialog: { kind: "edit", memberId: id } }),
      RequestedCloseDialog: () => $.evolve({ dialog: null }),
      ReceivedRecoveryCode: ({ recoveryCode }) => $.evolve({ dialog: null, recoveryCode }),
      ClickedWrittenDown: () => $.evolve({ recoveryCode: null }),
      ClickedRemove: ({ id }) => $.evolve({ removing: id }),
      RequestedCloseRemove: () => $.evolve({ removing: null }),
      ConfirmedRemove: () => {
        const member = memberOf(rosterOf($.reads.status.staff), $.model.removing);
        return member === null
          ? $.evolve({ removing: null })
          : $.evolve({ removing: null }).run(
              RemoveStaff.make({ id: member.id, name: member.name }),
            );
      },
      UpdatedAutoLock: ({ value }) => $.evolve({ draft: value }),
      SubmittedAutoLock: () => {
        const next = lockMinutes($.model.draft ?? String(minutes));
        return !validMinutes(next) || next === minutes || $.model.busy !== "idle"
          ? $.model
          : $.evolve({ busy: "lock" }).run(SetAutoLock.make({ minutes: next }));
      },
      ClickedRenew: () => $.evolve({ renewing: true }),
      RequestedCloseRenew: () => $.evolve({ renewing: false }),
      ConfirmedRenew: () =>
        $.evolve({ renewing: false, busy: "renew" }).run(RenewRecoveryCode.make()),
      ClickedTurnOff: () => $.evolve({ turningOff: true }),
      RequestedCloseTurnOff: () => $.evolve({ turningOff: false }),
      ConfirmedTurnOff: () =>
        $.evolve({ turningOff: false, busy: "turnOff" }).run(TurnOffStaff.make()),
      SucceededRemoveStaff: ({ name }) =>
        $.send(ToastProvider, Toast.success({ id: "staff-removed", title: `${name} removed` })),
      SucceededSetAutoLock: ({ minutes: saved }) =>
        idle.evolve({ draft: null }).send(
          ToastProvider,
          Toast.success({
            id: "staff-auto-lock",
            title: `The app locks after ${saved} idle minutes`,
          }),
        ),
      SucceededRenewRecoveryCode: ({ recoveryCode }) => idle.evolve({ recoveryCode }),
      SucceededTurnOffStaff: () =>
        idle
          .send(ToastProvider, Toast.success({ id: "staff-off", title: "Staff PINs are off" }))
          .send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedReleaseSaleDrafts()),
      FailedStaffCommand: ({ message }) =>
        idle.send(ToastProvider, Toast.error({ id: "staff-command-failed", title: message })),
    });
  },
  view: (h, model) => {
    const staff = Option.getOrNull(h.reads.status.staff);
    const roster = rosterOf(h.reads.status.staff);
    const editing = model.dialog === null ? null : memberOf(roster, model.dialog.memberId);
    const dialog =
      model.dialog === null || (model.dialog.kind === "edit" && editing === null)
        ? null
        : StaffForm(h, {
            key: `form-${model.dialog.kind}-${model.dialog.memberId ?? "new"}`,
            props: { kind: model.dialog.kind, member: editing },
            onEmit: {
              RequestedClose: () => StaffSettingsMessage.RequestedCloseDialog(),
              IssuedRecoveryCode: ({ recoveryCode }) =>
                StaffSettingsMessage.ReceivedRecoveryCode({ recoveryCode }),
            },
          });
    const code = model.recoveryCode;
    const recoveryDialog = AlertDialog(h, {
      key: "recovery-code",
      props: { open: code !== null },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => undefined,
        Settled: () => undefined,
      },
      view: (alert) =>
        h.div(
          AlertDialogPopup(h, alert, {
            children: [
              AlertDialogHeader(h).children(
                AlertDialogTitle(h, alert).children("Write down your recovery code"),
              ),
              h.div
                .class("px-6 pb-6")
                .children(code !== null && RecoveryCode(h, { key: "code", props: { code } })),
              AlertDialogFooter(h).children(
                Button(h)
                  .on("click", StaffSettingsMessage.ClickedWrittenDown())
                  .children(WRITTEN_DOWN),
              ),
            ],
          }),
        ),
    });

    if (staff === null) return h.div.class("contents").children(recoveryDialog);

    if (staff._tag === "solo") {
      return h.div.class("contents").children(
        FrameCard(h, {
          title: "Staff",
          children: [
            h.div
              .class("flex items-center justify-between gap-4 text-sm")
              .children(
                h.p
                  .class("min-w-0 text-muted-foreground")
                  .children(
                    "You are working alone. Turn on staff PINs when someone else starts using this computer, or to lock the app when you step away.",
                  ),
                Button(h, { size: "sm" })
                  .class("shrink-0")
                  .on("click", StaffSettingsMessage.RequestedOwnerSetup())
                  .children("Turn on staff PINs"),
              ),
          ],
        }),
        dialog,
        recoveryDialog,
      );
    }

    if (staff._tag !== "unlocked" || staff.actor.role !== "owner") {
      return h.div.class("contents").children(recoveryDialog);
    }

    const shownMinutes = model.draft ?? String(staff.autoLockMinutes);
    const next = lockMinutes(shownMinutes);
    const lockValid = validMinutes(next);
    const removing = memberOf(roster, model.removing);
    return h.div.class("contents").children(
      FrameCard(h, {
        title: "Staff",
        description: `${staff.staff.length} on this computer`,
        action: [
          Button(h, { size: "sm" })
            .on("click", StaffSettingsMessage.RequestedAddStaff())
            .children(Icon(h, UserAdd01Icon), "Add staff"),
        ],
        children: [
          h.ul
            .attr("data-testid", "staff-roster")
            .class("flex flex-col divide-y text-sm")
            .children(
              ownerFirst(staff.staff).map((member) =>
                h.li
                  .key(member.id)
                  .attr("data-testid", "staff-row")
                  .class("flex items-center gap-3 py-2 first:pt-0 last:pb-0")
                  .children(
                    h.span
                      .attr("title", member.name)
                      .class("min-w-0 flex-1 truncate font-medium")
                      .children(member.name),
                    Badge(h, {
                      variant: member.role === "owner" ? "secondary" : "outline",
                    }).children(staffRoleLabel(member.role)),
                    Button(h, { size: "icon-sm", variant: "ghost" })
                      .attr("aria-label", `Edit ${member.name}`)
                      .on("click", StaffSettingsMessage.RequestedEditStaff({ id: member.id }))
                      .children(Icon(h, PencilEdit02Icon)),
                    Button(h, { size: "icon-sm", variant: "ghost" })
                      .attr("aria-label", `Remove ${member.name}`)
                      .disabled(member.role === "owner")
                      .on("click", StaffSettingsMessage.ClickedRemove({ id: member.id }))
                      .children(Icon(h, Delete02Icon)),
                  ),
              ),
            ),
        ],
      }),
      FrameCard(h, {
        title: "Locking and recovery",
        children: [
          h.dl.class("flex flex-col divide-y text-sm").children(
            h.div.class("flex items-center justify-between gap-4 pb-3").children(
              h.div
                .class("min-w-0")
                .children(
                  h.dt.children(h.label.attr("for", "staff-auto-lock").children("Lock when idle")),
                  h.dd
                    .class("text-xs text-muted-foreground")
                    .children(
                      `Minutes without mouse or keyboard before the app asks for a PIN. From 1 to ${MAX_AUTO_LOCK_MINUTES}, normally ${DEFAULT_AUTO_LOCK_MINUTES}.`,
                    ),
                ),
              h.form
                .attr("novalidate", "")
                .class("flex shrink-0 items-center gap-2")
                .on("submit", StaffSettingsMessage.SubmittedAutoLock())
                .children(
                  Input(h, {
                    size: "sm",
                    class: "w-20",
                    element: h.input.attrs({
                      id: "staff-auto-lock",
                      "aria-invalid": lockValid ? undefined : "true",
                      inputmode: "numeric",
                      max: String(MAX_AUTO_LOCK_MINUTES),
                      min: "1",
                      name: "minutes",
                      type: "number",
                    }),
                    props: { value: shownMinutes },
                    onUpdate: ({ value }) => StaffSettingsMessage.UpdatedAutoLock({ value }),
                  }),
                  Button(h, { loading: model.busy === "lock", size: "sm", variant: "outline" })
                    .attr("type", "submit")
                    .disabled(!lockValid || next === staff.autoLockMinutes)
                    .children("Save"),
                ),
            ),
            h.div.class("flex items-center justify-between gap-4 py-3").children(
              h.div
                .class("min-w-0")
                .children(
                  h.dt.children("Recovery code"),
                  h.dd
                    .class("text-xs text-muted-foreground")
                    .children(
                      "The only way back in if the owner PIN is forgotten. Making a new one stops the old one working.",
                    ),
                ),
              Button(h, { loading: model.busy === "renew", size: "sm", variant: "outline" })
                .class("shrink-0")
                .disabled(model.busy !== "idle")
                .on("click", StaffSettingsMessage.ClickedRenew())
                .children("New recovery code"),
            ),
            h.div.class("flex items-center justify-between gap-4 pt-3").children(
              h.div
                .class("min-w-0")
                .children(
                  h.dt.children("Work alone"),
                  h.dd
                    .class("text-xs text-muted-foreground")
                    .children("Removes every staff member and stops the app locking."),
                ),
              Button(h, {
                loading: model.busy === "turnOff",
                size: "sm",
                variant: "destructive-outline",
              })
                .class("shrink-0")
                .disabled(model.busy !== "idle")
                .on("click", StaffSettingsMessage.ClickedTurnOff())
                .children("Turn off staff PINs"),
            ),
          ),
        ],
      }),
      StaffActivity(h, { key: "activity" }),
      dialog,
      confirmDialog(h, {
        key: "remove",
        open: removing !== null,
        title: removing ? `Remove ${removing.name}?` : "Remove staff member?",
        description:
          "They will no longer be able to unlock the app. Sales they made keep their name.",
        action: "Remove",
        destructive: true,
        onClose: StaffSettingsMessage.RequestedCloseRemove(),
        onConfirm: StaffSettingsMessage.ConfirmedRemove(),
      }),
      confirmDialog(h, {
        key: "renew",
        open: model.renewing,
        title: "Make a new recovery code?",
        description: "The code you wrote down before stops working. The new code is shown once.",
        action: "Make a new code",
        onClose: StaffSettingsMessage.RequestedCloseRenew(),
        onConfirm: StaffSettingsMessage.ConfirmedRenew(),
      }),
      confirmDialog(h, {
        key: "turn-off",
        open: model.turningOff,
        title: "Turn off staff PINs?",
        description:
          "Every staff member is removed, including you as owner, and the app will no longer lock. Sales your staff have parked stay open on New Sale.",
        action: "Turn off",
        destructive: true,
        onClose: StaffSettingsMessage.RequestedCloseTurnOff(),
        onConfirm: StaffSettingsMessage.ConfirmedTurnOff(),
      }),
      recoveryDialog,
    );
  },
});

export const StaffSettings = StaffSettingsNoDeps.pipe(
  Component.provide([
    RemoveStaff.layer,
    SetAutoLock.layer,
    RenewRecoveryCode.layer,
    TurnOffStaff.layer,
  ]),
);
