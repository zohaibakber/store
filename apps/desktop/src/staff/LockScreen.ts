import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { StaffId, StaffMember } from "@store/contracts";
import { initials } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { FormField } from "@/components/FormField";
import { Icon } from "@/components/Icon";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import {
  EMPTY_SECRET,
  isPin,
  newPinProblem,
  ownerFirst,
  PIN_HINT,
  Secret,
  staffRoleLabel,
} from "@/staff/access";
import {
  asRefusal,
  isThrottled,
  NO_REFUSAL,
  Refusal,
  refusalMessage,
  RefusalFailure,
  refusalOf,
  throttleTicks,
} from "@/staff/Refusal";
import { PinInput, StaffScreen, StaffScreenHeader } from "@/staff/StaffScreen";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";

const PinField = Html.ref("LockPinField", "input");
const MemberRow = Html.ref("LockMember", "button");

const focusedMember = (staff: ReadonlyArray<StaffMember>, lastActorId: StaffId | null) =>
  ownerFirst(staff).find((member) => member.id === lastActorId)?.id ?? ownerFirst(staff)[0]?.id;

const memberAfterKey = (
  members: ReadonlyArray<StaffMember>,
  from: StaffId,
  key: string,
): StaffId | undefined => {
  const current = members.findIndex((member) => member.id === from);
  const wrap = (index: number) => members[(index + members.length) % members.length]?.id;
  switch (key) {
    case "ArrowDown":
      return wrap(current + 1);
    case "ArrowUp":
      return wrap(current - 1);
    case "Home":
      return wrap(0);
    case "End":
      return wrap(members.length - 1);
  }
  const letter = key.toLowerCase();
  return members
    .map((_, offset) => members[(current + 1 + offset) % members.length])
    .find((member) => member?.name.toLowerCase().startsWith(letter))?.id;
};

const throttle = <Msg>(refusal: Refusal, changed: (now: number) => Msg) =>
  isThrottled(refusal) && Subscription.make("throttle", throttleTicks.pipe(Stream.map(changed)));

const PinEntryMessage = UiSchema.TaggedEnum({
  UpdatedPin: { pin: Secret },
  SubmittedPin: {},
  PressedFormKey: { key: Schema.String },
  ClickedBack: {},
  ChangedNow: { now: Schema.Number },
  SucceededUnlock: {},
  FailedUnlock: RefusalFailure.fields,
});

const PinEntryEvents = UiSchema.TaggedEnum({ RequestedBack: {} });

class Unlock extends Command.Service<Unlock>()("staff/Unlock", {
  args: { staffId: StaffId, pin: Secret },
  success: PinEntryMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("Unlock", input)).pipe(
            Effect.as(PinEntryMessage.SucceededUnlock()),
            Effect.catch((failure) =>
              Effect.map(refusalOf(failure), (refusal) => PinEntryMessage.FailedUnlock(refusal)),
            ),
          ),
    ),
  );
}

const PinEntryNoDeps = Html.component({
  name: "PinEntry",
  props: Schema.Struct({ member: StaffMember, canGoBack: Schema.Boolean }),
  model: Schema.Struct({ pin: Secret, busy: Schema.Boolean, refusal: Refusal }),
  message: PinEntryMessage,
  events: PinEntryEvents,
  restore: false,
}).make({
  init: ($) =>
    $.set({ pin: EMPTY_SECRET, busy: false, refusal: NO_REFUSAL }).run(
      HtmlCommand.focus(PinField, () => undefined).pipe(Command.asNoop),
    ),
  update: ($, message) =>
    PinEntryMessage.match(message, {
      UpdatedPin: ({ pin }) => ($.model.busy ? $.model : $.evolve({ pin })),
      SubmittedPin: () =>
        $.model.busy || isThrottled($.model.refusal) || !isPin($.model.pin)
          ? $.model
          : $.evolve({
              pin: EMPTY_SECRET,
              busy: true,
              refusal: (refusal) => ({ ...refusal, error: null }),
            }).run(Unlock.make({ staffId: $.props.member.id, pin: $.model.pin })),
      PressedFormKey: ({ key }) =>
        key === "Escape" && $.props.canGoBack ? $.emit(PinEntryEvents.RequestedBack()) : $.model,
      ClickedBack: () => $.emit(PinEntryEvents.RequestedBack()),
      ChangedNow: ({ now }) => $.evolve({ refusal: (refusal) => ({ ...refusal, now }) }),
      SucceededUnlock: () => $.evolve({ busy: false }),
      FailedUnlock: (failure) =>
        $.evolve({ busy: false, refusal: asRefusal(failure) }).run(
          HtmlCommand.focus(PinField, () => undefined).pipe(Command.asNoop),
        ),
    }),
  subscriptions: ({ model }) => [
    throttle(model.refusal, (now) => PinEntryMessage.ChangedNow({ now })),
  ],
  view: (h, model) => {
    const { member } = h.props;
    const message = refusalMessage(model.refusal);
    const blocked = model.busy || isThrottled(model.refusal);
    return h.form
      .attr("novalidate", "")
      .class("flex flex-col gap-6")
      .on("submit", PinEntryMessage.SubmittedPin())
      .on("keydown", ({ key }) => PinEntryMessage.PressedFormKey({ key }))
      .children(
        h.div
          .class("flex flex-col items-center gap-2 text-center")
          .children(
            h.span
              .class(
                "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium select-none",
              )
              .children(initials(member.name)),
            h.h1
              .attr("data-testid", "lock-selected-member")
              .class("max-w-full truncate text-lg font-medium")
              .children(member.name),
            h.p.class("text-xs text-muted-foreground").children(staffRoleLabel(member.role)),
          ),
        FormField(h, {
          id: "lock-pin",
          label: "PIN",
          error: message ?? undefined,
          control: [
            PinInput(h, {
              id: "lock-pin",
              name: "pin",
              value: model.pin,
              disabled: blocked,
              invalid: message !== null,
              element: h.input.ref(PinField).attr("autofocus", ""),
              onUpdate: (pin) => PinEntryMessage.UpdatedPin({ pin }),
            }),
          ],
        }),
        h.div
          .class("flex flex-col gap-2")
          .children(
            Button(h, { loading: model.busy })
              .attr("type", "submit")
              .class("w-full")
              .disabled(isThrottled(model.refusal))
              .children("Unlock"),
            h.props.canGoBack &&
              Button(h, { variant: "ghost" })
                .attr("type", "button")
                .class("w-full")
                .on("click", PinEntryMessage.ClickedBack())
                .children(Icon(h, ArrowLeft01Icon).attr("aria-hidden", "true"), "Someone else"),
          ),
      );
  },
});

const PinEntry = PinEntryNoDeps.pipe(Component.provide(Unlock.layer));

const OwnerRecoveryMessage = UiSchema.TaggedEnum({
  UpdatedCode: { code: Secret },
  UpdatedPin: { pin: Secret },
  UpdatedAgain: { again: Secret },
  SubmittedRecovery: {},
  PressedFormKey: { key: Schema.String },
  ClickedBack: {},
  ChangedNow: { now: Schema.Number },
  SucceededRecoverOwner: { recoveryCode: Secret },
  FailedRecoverOwner: RefusalFailure.fields,
});

const OwnerRecoveryEvents = UiSchema.TaggedEnum({
  RequestedBack: {},
  Recovered: { recoveryCode: Secret },
});

class RecoverOwner extends Command.Service<RecoverOwner>()("staff/RecoverOwner", {
  args: { recoveryCode: Secret, pin: Secret },
  success: OwnerRecoveryMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("RecoverOwner", input)).pipe(
            Effect.map(({ recoveryCode }) =>
              OwnerRecoveryMessage.SucceededRecoverOwner({
                recoveryCode: Redacted.make(recoveryCode),
              }),
            ),
            Effect.catch((failure) =>
              Effect.map(refusalOf(failure), (refusal) =>
                OwnerRecoveryMessage.FailedRecoverOwner(refusal),
              ),
            ),
          ),
    ),
  );
}

const OwnerRecoveryNoDeps = Html.component({
  name: "OwnerRecovery",
  model: Schema.Struct({
    code: Secret,
    pin: Secret,
    again: Secret,
    pinError: Schema.NullOr(Schema.String),
    busy: Schema.Boolean,
    refusal: Refusal,
  }),
  message: OwnerRecoveryMessage,
  events: OwnerRecoveryEvents,
  restore: false,
}).make({
  init: () => ({
    code: EMPTY_SECRET,
    pin: EMPTY_SECRET,
    again: EMPTY_SECRET,
    pinError: null,
    busy: false,
    refusal: NO_REFUSAL,
  }),
  update: ($, message) =>
    OwnerRecoveryMessage.match(message, {
      UpdatedCode: ({ code }) => ($.model.busy ? $.model : $.evolve({ code })),
      UpdatedPin: ({ pin }) => ($.model.busy ? $.model : $.evolve({ pin })),
      UpdatedAgain: ({ again }) => ($.model.busy ? $.model : $.evolve({ again })),
      SubmittedRecovery: () => {
        if (
          $.model.busy ||
          isThrottled($.model.refusal) ||
          !Str.hasNonWhitespace(Redacted.value($.model.code))
        ) {
          return $.model;
        }
        const problem = newPinProblem($.model.pin, $.model.again);
        return problem !== null
          ? $.evolve({ pinError: problem })
          : $.evolve({
              pinError: null,
              busy: true,
              refusal: (refusal) => ({ ...refusal, error: null }),
            }).run(
              RecoverOwner.make({
                recoveryCode: Redacted.make(Redacted.value($.model.code).trim()),
                pin: $.model.pin,
              }),
            );
      },
      PressedFormKey: ({ key }) =>
        key === "Escape" ? $.emit(OwnerRecoveryEvents.RequestedBack()) : $.model,
      ClickedBack: () => $.emit(OwnerRecoveryEvents.RequestedBack()),
      ChangedNow: ({ now }) => $.evolve({ refusal: (refusal) => ({ ...refusal, now }) }),
      SucceededRecoverOwner: ({ recoveryCode }) =>
        $.evolve({ busy: false }).emit(OwnerRecoveryEvents.Recovered({ recoveryCode })),
      FailedRecoverOwner: (failure) => $.evolve({ busy: false, refusal: asRefusal(failure) }),
    }),
  subscriptions: ({ model }) => [
    throttle(model.refusal, (now) => OwnerRecoveryMessage.ChangedNow({ now })),
  ],
  view: (h, model) => {
    const message = refusalMessage(model.refusal);
    const blocked = model.busy || isThrottled(model.refusal);
    return h.form
      .attr("novalidate", "")
      .class("flex flex-col gap-6")
      .on("submit", OwnerRecoveryMessage.SubmittedRecovery())
      .on("keydown", ({ key }) => OwnerRecoveryMessage.PressedFormKey({ key }))
      .children(
        StaffScreenHeader(h, {
          description:
            "Enter the recovery code you wrote down when staff PINs were turned on, then choose a new owner PIN.",
          title: "Reset the owner PIN",
        }),
        FormField(h, {
          id: "recover-code",
          label: "Recovery code",
          error: message ?? undefined,
          control: [
            Input(h, {
              props: { value: Redacted.value(model.code), disabled: blocked },
              onUpdate: ({ value }) =>
                OwnerRecoveryMessage.UpdatedCode({ code: Redacted.make(value) }),
              element: h.input.attrs({
                "aria-invalid": message !== null ? "true" : undefined,
                autocapitalize: "characters",
                autocomplete: "off",
                autofocus: "",
                id: "recover-code",
                name: "recoveryCode",
                spellcheck: "false",
                type: "text",
              }),
            }),
          ],
        }),
        FormField(h, {
          id: "recover-pin",
          label: "New owner PIN",
          description: PIN_HINT,
          invalid: model.pinError !== null,
          control: [
            PinInput(h, {
              id: "recover-pin",
              name: "pin",
              value: model.pin,
              disabled: blocked,
              invalid: model.pinError !== null,
              onUpdate: (pin) => OwnerRecoveryMessage.UpdatedPin({ pin }),
            }),
          ],
        }),
        FormField(h, {
          id: "recover-pin-again",
          label: "New owner PIN again",
          error: model.pinError ?? undefined,
          control: [
            PinInput(h, {
              id: "recover-pin-again",
              name: "pinAgain",
              value: model.again,
              disabled: blocked,
              invalid: model.pinError !== null,
              onUpdate: (again) => OwnerRecoveryMessage.UpdatedAgain({ again }),
            }),
          ],
        }),
        h.div
          .class("flex flex-col gap-2")
          .children(
            Button(h, { loading: model.busy })
              .attr("type", "submit")
              .class("w-full")
              .disabled(isThrottled(model.refusal))
              .children("Reset owner PIN"),
            Button(h, { variant: "ghost" })
              .attr("type", "button")
              .class("w-full")
              .on("click", OwnerRecoveryMessage.ClickedBack())
              .children(Icon(h, ArrowLeft01Icon).attr("aria-hidden", "true"), "Back"),
          ),
      );
  },
});

const OwnerRecovery = OwnerRecoveryNoDeps.pipe(Component.provide(RecoverOwner.layer));

const LockView = UiSchema.TaggedEnum({
  List: {},
  Pin: { id: StaffId },
  Recover: {},
});

const LockScreenMessage = UiSchema.TaggedEnum({
  PickedMember: { id: StaffId },
  PressedMemberKey: { id: StaffId, key: Schema.String },
  ReturnedToList: {},
  ClickedForgotPin: {},
  RecoveredOwner: { recoveryCode: Secret },
});

export const LockScreenEvents = UiSchema.TaggedEnum({
  Recovered: { recoveryCode: Secret },
});

export const LockScreen = Html.component({
  name: "LockScreen",
  props: Schema.Struct({
    lastActorId: Schema.NullOr(StaffId),
    staff: Schema.Array(StaffMember),
  }),
  model: Schema.Struct({ view: LockView }),
  message: LockScreenMessage,
  events: LockScreenEvents,
  restore: false,
}).make({
  init: ($) => {
    const first = focusedMember($.props.staff, $.props.lastActorId);
    const list = $.set({ view: LockView.List() });
    return first === undefined || $.props.staff.length === 1
      ? list
      : list.run(HtmlCommand.focus(MemberRow.at(first), () => undefined).pipe(Command.asNoop));
  },
  update: ($, message) =>
    LockScreenMessage.match(message, {
      PickedMember: ({ id }) => $.evolve({ view: LockView.Pin({ id }) }),
      PressedMemberKey: ({ id, key }) => {
        const target = memberAfterKey(ownerFirst($.props.staff), id, key);
        return target === undefined
          ? $.model
          : $.run(HtmlCommand.focus(MemberRow.at(target), () => undefined).pipe(Command.asNoop));
      },
      ReturnedToList: () => {
        const first = focusedMember($.props.staff, $.props.lastActorId);
        const list = $.evolve({ view: LockView.List() });
        return first === undefined
          ? list
          : list.run(HtmlCommand.focus(MemberRow.at(first), () => undefined).pipe(Command.asNoop));
      },
      ClickedForgotPin: () => $.evolve({ view: LockView.Recover() }),
      RecoveredOwner: ({ recoveryCode }) => $.emit(LockScreenEvents.Recovered({ recoveryCode })),
    }),
  view: (h, model) => {
    const members = ownerFirst(h.props.staff);
    const only = members.length === 1 ? members[0] : undefined;
    const picked = LockView.match(model.view, {
      List: () => undefined,
      Pin: ({ id }) => members.find((member) => member.id === id),
      Recover: () => undefined,
    });
    const selected = model.view._tag === "Recover" ? undefined : (only ?? picked);
    return StaffScreen(h).children(
      model.view._tag === "Recover"
        ? OwnerRecovery(h, {
            key: "recover",
            onEmit: {
              RequestedBack: () => LockScreenMessage.ReturnedToList(),
              Recovered: ({ recoveryCode }) => LockScreenMessage.RecoveredOwner({ recoveryCode }),
            },
          })
        : [
            selected !== undefined
              ? PinEntry(h, {
                  key: `pin-${selected.id}`,
                  props: { member: selected, canGoBack: only === undefined },
                  onEmit: { RequestedBack: () => LockScreenMessage.ReturnedToList() },
                })
              : h.div
                  .key("members")
                  .class("flex flex-col gap-6")
                  .children(
                    StaffScreenHeader(h, {
                      description: "Pick your name, then type your PIN.",
                      title: "Who is using the app?",
                    }),
                    h.ul
                      .attr("aria-label", "Staff")
                      .class("flex flex-col gap-1")
                      .children(
                        members.map((member) =>
                          h.li.key(member.id).children(
                            Button(h, { size: "lg", variant: "outline" })
                              .ref(MemberRow.at(member.id))
                              .attrs({
                                "data-testid": "lock-member",
                                type: "button",
                              })
                              .on(
                                "keydown",
                                ({ alt, ctrl, key, meta }) =>
                                  !alt &&
                                  !ctrl &&
                                  !meta &&
                                  (["ArrowDown", "ArrowUp", "Home", "End"].includes(key) ||
                                    (key.length === 1 && key !== " "))
                                    ? LockScreenMessage.PressedMemberKey({ id: member.id, key })
                                    : undefined,
                                { preventDefault: true },
                              )
                              .class("w-full justify-start")
                              .on("click", LockScreenMessage.PickedMember({ id: member.id }))
                              .children(
                                h.span
                                  .class("min-w-0 flex-1 truncate text-start")
                                  .children(member.name),
                                h.span
                                  .class("text-xs text-muted-foreground")
                                  .children(staffRoleLabel(member.role)),
                              ),
                          ),
                        ),
                      ),
                  ),
            Button(h, { size: "sm", variant: "link" })
              .attr("type", "button")
              .class("self-center")
              .on("click", LockScreenMessage.ClickedForgotPin())
              .children("Forgot owner PIN"),
          ],
    );
  },
});
