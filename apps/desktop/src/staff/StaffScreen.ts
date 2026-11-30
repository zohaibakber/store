import { Command, Component, UiSchema } from "@effect/ui";
import type { InputElement } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { Copy01Icon } from "@hugeicons/core-free-icons";
import { MAX_STAFF_PIN_LENGTH } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { Brand, PageLoading } from "@/components/Loading";
import { pinDigits } from "@/components/staff/access";
import { ShellClient } from "@/platform/ShellClient";
import { TitleBar, TitleBarEnd, TitleBarStart } from "@/shell/TitleBar";
import { WindowControls } from "@/shell/WindowControls";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { Toast, ToastProvider } from "@/ui/Toast";

export const WRITTEN_DOWN = "I have written it down";

export const StaffScreen = <M>(h: Html.H<M>) =>
  h.div.class("flex w-full max-w-sm flex-col gap-6").forward((content) =>
    h.div
      .attr("data-slot", "staff-screen")
      .class("flex h-svh min-h-0 flex-col overflow-hidden bg-background")
      .children(
        TitleBar(h).children(
          TitleBarStart(h).children(Brand(h, "size-5 rounded-sm")),
          h.span,
          TitleBarEnd(h).children(WindowControls(h, { key: "window-controls" })),
        ),
        h.main
          .class("flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto p-6")
          .children(content),
      ),
  );

export const StaffScreenLoading = <M>(h: Html.H<M>) => StaffScreen(h).children(PageLoading(h));

export const StaffScreenHeader = <M>(
  h: Html.H<M>,
  options: { readonly title: string; readonly description?: string | undefined },
) =>
  h.div
    .class("flex flex-col items-center gap-2 text-center")
    .children(
      h.h1.class("text-lg font-medium").children(options.title),
      options.description !== undefined &&
        h.p.class("text-xs text-muted-foreground").children(options.description),
    );

export const PinInput = <M>(
  h: Html.H<M>,
  options: {
    readonly id: string;
    readonly name: string;
    readonly value: string;
    readonly onUpdate: (pin: string) => NoInfer<M>;
    readonly disabled?: boolean;
    readonly invalid?: boolean;
    readonly element?: InputElement<M>;
  },
) =>
  Input(h, {
    props: { value: options.value, disabled: options.disabled === true },
    onUpdate: ({ value }) => options.onUpdate(pinDigits(value)),
    element: (options.element ?? h.input).attrs({
      autocomplete: "off",
      "aria-invalid": options.invalid === true ? "true" : undefined,
      id: options.id,
      inputmode: "numeric",
      maxlength: String(MAX_STAFF_PIN_LENGTH),
      name: options.name,
      type: "password",
    }),
  });

const RecoveryCodeMessage = UiSchema.TaggedEnum({
  ClickedCopyCode: {},
  SucceededCopyCode: {},
  FailedCopyCode: {},
});

class CopyRecoveryCode extends Command.Service<CopyRecoveryCode>()("staff/CopyRecoveryCode", {
  args: { code: Schema.String },
  success: RecoveryCodeMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ code }) =>
          shell.ShareCopyText({ text: code }).pipe(
            Effect.match({
              onFailure: () => RecoveryCodeMessage.FailedCopyCode(),
              onSuccess: () => RecoveryCodeMessage.SucceededCopyCode(),
            }),
          ),
    ),
  );
}

export const RecoveryCodeNoDeps = Html.component({
  name: "RecoveryCode",
  props: Schema.Struct({ code: Schema.String }),
  model: Schema.Null,
  message: RecoveryCodeMessage,
  restore: false,
}).make({
  init: () => null,
  update: ($, message) =>
    RecoveryCodeMessage.match(message, {
      ClickedCopyCode: () => $.run(CopyRecoveryCode.make({ code: $.props.code })),
      SucceededCopyCode: () =>
        $.send(
          ToastProvider,
          Toast.success({ id: "recovery-code-copied", title: "Recovery code copied" }),
        ),
      FailedCopyCode: () =>
        $.send(
          ToastProvider,
          Toast.error({
            id: "recovery-code-copy-failed",
            title: "Could not copy. Write the code down.",
          }),
        ),
    }),
  view: (h) =>
    h.div
      .class("flex flex-col items-center gap-3")
      .children(
        h.output
          .attrs({ "aria-label": "Recovery code", "data-testid": "recovery-code" })
          .class("text-center text-2xl font-medium tracking-widest break-all select-all")
          .children(h.props.code),
        Button(h, { size: "sm", variant: "outline" })
          .on("click", RecoveryCodeMessage.ClickedCopyCode())
          .children(Icon(h, Copy01Icon).attr("aria-hidden", "true"), "Copy code"),
        h.p
          .class("text-center text-sm text-muted-foreground")
          .children(
            "This code is the only way back in if the owner PIN is forgotten. It is shown once. Write it down and keep it away from this computer.",
          ),
      ),
});

export const RecoveryCode = RecoveryCodeNoDeps.pipe(Component.provide(CopyRecoveryCode.layer));
