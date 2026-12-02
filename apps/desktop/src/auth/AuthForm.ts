import { EmailAddress, LoginRoute, normalizeEmail } from "@store/auth";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Component, UiSchema, Validation, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { AuthHeader, PasswordInput, SERVER_UNREACHABLE, UseAnotherEmail } from "@/auth/AuthScreen";
import { FormField } from "@/components/FormField";
import { SignInCredentials, SignInFailed } from "@/host/shell-rpcs";
import { ShellClient } from "@/platform/ShellClient";
import { Alert, AlertDescription, AlertTitle } from "@/ui/Alert";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { Separator } from "@/ui/Separator";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const OTP_PATTERN = /^\d{6}$/u;

const EmailValidation = Validation.make({
  email: {
    required: "Enter your email.",
    rules: [[(email) => EMAIL_PATTERN.test(email.trim()), "Enter a valid email address."]],
  },
});

const PasswordValidation = Validation.make({
  password: { required: "Enter your password." },
});

const OtpValidation = Validation.make({
  code: {
    required: "Enter the 6-digit code.",
    rules: [[(code) => OTP_PATTERN.test(code.trim()), "Enter the 6-digit code."]],
  },
});

const RegistrationValidation = Validation.make({
  name: {
    required: "Enter your name.",
    rules: [[Str.hasNonWhitespace, "Enter your name."]],
  },
  password: {
    required: "Choose a password.",
    rules: [
      [
        (password) =>
          password.length >= 10 && password.length <= 100 && password === password.trim(),
        "Use 10 to 100 characters. No leading or trailing spaces.",
      ],
    ],
  },
});

const firstError = (field: { readonly _tag: string; readonly errors?: ReadonlyArray<string> }) =>
  field._tag === "Invalid" ? field.errors?.[0] : undefined;

const Step = <M, R>(
  h: Html.H<M>,
  options: { readonly onSubmit: NoInfer<M>; readonly children: View.Children<M, R> },
) =>
  h.form
    .attr("novalidate", "")
    .class("flex flex-col gap-6")
    .on("submit", options.onSubmit)
    .children(options.children);

const submitButton = <M>(h: Html.H<M>, busy: boolean, label: string) =>
  Button(h, { loading: busy }).class("w-full").attr("type", "submit").children(label);

const IdentifierMessage = UiSchema.TaggedEnum({
  UpdatedEmail: { email: Schema.String },
  SubmittedIdentifier: {},
  ClickedGoogle: {},
});

const IdentifierEvents = UiSchema.TaggedEnum({
  Continued: { email: Schema.String },
  RequestedGoogle: {},
});

const IdentifierStep = Html.component({
  name: "IdentifierStep",
  props: Schema.Struct({ emailBusy: Schema.Boolean, googleBusy: Schema.Boolean }),
  model: EmailValidation.State,
  message: IdentifierMessage,
  events: IdentifierEvents,
  restore: false,
}).make({
  init: () => EmailValidation.init({ email: "" }),
  update: ($, message) =>
    IdentifierMessage.match(message, {
      UpdatedEmail: ({ email }) => $.set(EmailValidation.change($.model, "email", email)),
      SubmittedIdentifier: () => {
        const form = EmailValidation.submit($.model);
        const values = EmailValidation.validate(form).value;
        return Option.match(values, {
          onNone: () => $.set(form),
          onSome: ({ email }) =>
            $.props.emailBusy || $.props.googleBusy
              ? $.set(form)
              : $.set(form).emit(IdentifierEvents.Continued({ email })),
        });
      },
      ClickedGoogle: () =>
        $.props.emailBusy || $.props.googleBusy
          ? $.model
          : $.emit(IdentifierEvents.RequestedGoogle()),
    }),
  view: (h, model) => {
    const { emailBusy, googleBusy } = h.props;
    const error = firstError(EmailValidation.validate(model).fields.email);
    return h.div.class("flex flex-col gap-6").children(
      Step(h, {
        onSubmit: IdentifierMessage.SubmittedIdentifier(),
        children: [
          AuthHeader(h, { title: "Sign in to Tabaaq" }),
          FormField(h, {
            id: "auth-email",
            label: "Email",
            error,
            control: [
              Input(h, {
                props: { value: model.values.email, disabled: emailBusy },
                onUpdate: ({ value }) => IdentifierMessage.UpdatedEmail({ email: value }),
                element: h.input.attrs({
                  id: "auth-email",
                  autocomplete: "email",
                  autofocus: "",
                  placeholder: "m@example.com",
                  type: "email",
                  "aria-invalid": error === undefined ? undefined : "true",
                }),
              }),
            ],
          }),
          submitButton(h, emailBusy, "Continue"),
          h.div
            .class("flex items-center gap-3")
            .children(
              Separator(h, { class: "flex-1" }),
              h.span.class("text-xs text-muted-foreground").children("Or"),
              Separator(h, { class: "flex-1" }),
            ),
          Button(h, { loading: googleBusy, variant: "outline" })
            .class("w-full")
            .on("click", IdentifierMessage.ClickedGoogle())
            .children(
              h.img
                .attrs({
                  alt: "",
                  "aria-hidden": "true",
                  src: `${import.meta.env.BASE_URL}google.svg`,
                })
                .class("size-4"),
              "Continue with Google",
            ),
        ],
      }),
    );
  },
});

const PasswordStepMessage = UiSchema.TaggedEnum({
  UpdatedPassword: { password: Schema.String },
  ToggledVisible: {},
  SubmittedPassword: {},
  ClickedAnotherEmail: {},
});

const PasswordStepEvents = UiSchema.TaggedEnum({
  Submitted: { password: Schema.String },
  RequestedAnotherEmail: {},
});

const PasswordStep = Html.component({
  name: "PasswordStep",
  props: Schema.Struct({ email: Schema.String, busy: Schema.Boolean }),
  model: Schema.Struct({ form: PasswordValidation.State, visible: Schema.Boolean }),
  message: PasswordStepMessage,
  events: PasswordStepEvents,
  restore: false,
}).make({
  init: () => ({ form: PasswordValidation.init({ password: "" }), visible: false }),
  update: ($, message) =>
    PasswordStepMessage.match(message, {
      UpdatedPassword: ({ password }) =>
        $.evolve({ form: (form) => PasswordValidation.change(form, "password", password) }),
      ToggledVisible: () => $.evolve({ visible: (visible) => !visible }),
      SubmittedPassword: () => {
        const form = PasswordValidation.submit($.model.form);
        return Option.match(PasswordValidation.validate(form).value, {
          onNone: () => $.evolve({ form }),
          onSome: ({ password }) =>
            $.props.busy
              ? $.evolve({ form })
              : $.evolve({ form }).emit(PasswordStepEvents.Submitted({ password })),
        });
      },
      ClickedAnotherEmail: () => $.emit(PasswordStepEvents.RequestedAnotherEmail()),
    }),
  view: (h, model) => {
    const { busy, email } = h.props;
    const error = firstError(PasswordValidation.validate(model.form).fields.password);
    return Step(h, {
      onSubmit: PasswordStepMessage.SubmittedPassword(),
      children: [
        AuthHeader(h, {
          title: "Enter your password",
          description: [
            `Signing in as ${email}. `,
            UseAnotherEmail(h, {
              disabled: busy,
              onClick: PasswordStepMessage.ClickedAnotherEmail(),
            }),
          ],
        }),
        FormField(h, {
          id: "auth-password",
          label: "Password",
          error,
          control: [
            PasswordInput(h, {
              id: "auth-password",
              autocomplete: "current-password",
              value: model.form.values.password,
              visible: model.visible,
              invalid: error !== undefined,
              disabled: busy,
              onUpdate: (password) => PasswordStepMessage.UpdatedPassword({ password }),
              onToggle: PasswordStepMessage.ToggledVisible(),
            }),
          ],
        }),
        submitButton(h, busy, "Sign in"),
      ],
    });
  },
});

const OtpStepMessage = UiSchema.TaggedEnum({
  UpdatedCode: { code: Schema.String },
  SubmittedCode: {},
  ClickedAnotherEmail: {},
});

const OtpStepEvents = UiSchema.TaggedEnum({
  Submitted: { code: Schema.String },
  RequestedAnotherEmail: {},
});

const OtpStep = Html.component({
  name: "OtpStep",
  props: Schema.Struct({
    email: Schema.String,
    developmentCode: Schema.NullOr(Schema.String),
    busy: Schema.Boolean,
  }),
  model: OtpValidation.State,
  message: OtpStepMessage,
  events: OtpStepEvents,
  restore: false,
}).make({
  init: () => OtpValidation.init({ code: "" }),
  update: ($, message) =>
    OtpStepMessage.match(message, {
      UpdatedCode: ({ code }) => $.set(OtpValidation.change($.model, "code", code)),
      SubmittedCode: () => {
        const form = OtpValidation.submit($.model);
        return Option.match(OtpValidation.validate(form).value, {
          onNone: () => $.set(form),
          onSome: ({ code }) =>
            $.props.busy
              ? $.set(form)
              : $.set(form).emit(OtpStepEvents.Submitted({ code: code.trim() })),
        });
      },
      ClickedAnotherEmail: () => $.emit(OtpStepEvents.RequestedAnotherEmail()),
    }),
  view: (h, model) => {
    const { busy, developmentCode, email } = h.props;
    const error = firstError(OtpValidation.validate(model).fields.code);
    return Step(h, {
      onSubmit: OtpStepMessage.SubmittedCode(),
      children: [
        AuthHeader(h, {
          title: "Enter your code",
          description: [
            `Email delivery is not enabled yet for ${email}.${developmentCode === null ? "" : ` Development code: ${developmentCode}`} `,
            UseAnotherEmail(h, { disabled: busy, onClick: OtpStepMessage.ClickedAnotherEmail() }),
          ],
        }),
        FormField(h, {
          id: "auth-code",
          label: "One-time code",
          error,
          control: [
            Input(h, {
              props: { value: model.values.code, disabled: busy },
              onUpdate: ({ value }) => OtpStepMessage.UpdatedCode({ code: value }),
              element: h.input.attrs({
                id: "auth-code",
                autocomplete: "one-time-code",
                autofocus: "",
                inputmode: "numeric",
                maxlength: "6",
                "aria-invalid": error === undefined ? undefined : "true",
              }),
            }),
          ],
        }),
        submitButton(h, busy, "Verify"),
      ],
    });
  },
});

const RegistrationMessage = UiSchema.TaggedEnum({
  UpdatedField: { name: Schema.Literals(["name", "password"]), value: Schema.String },
  ToggledVisible: {},
  SubmittedRegistration: {},
  ClickedAnotherEmail: {},
});

const RegistrationEvents = UiSchema.TaggedEnum({
  Submitted: { name: Schema.String, password: Schema.String },
  RequestedAnotherEmail: {},
});

const RegistrationStep = Html.component({
  name: "RegistrationStep",
  props: Schema.Struct({ email: Schema.String, busy: Schema.Boolean }),
  model: Schema.Struct({ form: RegistrationValidation.State, visible: Schema.Boolean }),
  message: RegistrationMessage,
  events: RegistrationEvents,
  restore: false,
}).make({
  init: () => ({ form: RegistrationValidation.init({ name: "", password: "" }), visible: false }),
  update: ($, message) =>
    RegistrationMessage.match(message, {
      UpdatedField: ({ name, value }) =>
        $.evolve({ form: (form) => RegistrationValidation.change(form, name, value) }),
      ToggledVisible: () => $.evolve({ visible: (visible) => !visible }),
      SubmittedRegistration: () => {
        const form = RegistrationValidation.submit($.model.form);
        return Option.match(RegistrationValidation.validate(form).value, {
          onNone: () => $.evolve({ form }),
          onSome: ({ name, password }) =>
            $.props.busy
              ? $.evolve({ form })
              : $.evolve({ form }).emit(
                  RegistrationEvents.Submitted({ name: name.trim(), password }),
                ),
        });
      },
      ClickedAnotherEmail: () => $.emit(RegistrationEvents.RequestedAnotherEmail()),
    }),
  view: (h, model) => {
    const { busy, email } = h.props;
    const { fields } = RegistrationValidation.validate(model.form);
    const nameError = firstError(fields.name);
    const passwordError = firstError(fields.password);
    return Step(h, {
      onSubmit: RegistrationMessage.SubmittedRegistration(),
      children: [
        AuthHeader(h, {
          title: "Create your account",
          description: [
            `Create an account for ${email}. `,
            UseAnotherEmail(h, {
              disabled: busy,
              onClick: RegistrationMessage.ClickedAnotherEmail(),
            }),
          ],
        }),
        FormField(h, {
          id: "auth-name",
          label: "Name",
          error: nameError,
          control: [
            Input(h, {
              props: { value: model.form.values.name, disabled: busy },
              onUpdate: ({ value }) => RegistrationMessage.UpdatedField({ name: "name", value }),
              element: h.input.attrs({
                id: "auth-name",
                autocomplete: "name",
                autofocus: "",
                "aria-invalid": nameError === undefined ? undefined : "true",
              }),
            }),
          ],
        }),
        FormField(h, {
          id: "auth-new-password",
          label: "Password",
          description:
            passwordError === undefined
              ? "Use 10 to 100 characters. No leading or trailing spaces."
              : undefined,
          error: passwordError,
          control: [
            PasswordInput(h, {
              id: "auth-new-password",
              autocomplete: "new-password",
              value: model.form.values.password,
              visible: model.visible,
              invalid: passwordError !== undefined,
              disabled: busy,
              onUpdate: (value) => RegistrationMessage.UpdatedField({ name: "password", value }),
              onToggle: RegistrationMessage.ToggledVisible(),
            }),
          ],
        }),
        submitButton(h, busy, "Create account"),
      ],
    });
  },
});

const AuthStep = Schema.Union([Schema.TaggedStruct("Identifier", {}), LoginRoute]);

const Busy = Schema.Literals(["idle", "email", "google"]);

const AuthFormMessage = UiSchema.TaggedEnum({
  ContinuedWithEmail: { email: Schema.String },
  RequestedGoogle: {},
  SubmittedPassword: { password: Schema.String },
  SubmittedCode: { code: Schema.String },
  SubmittedRegistration: { name: Schema.String, password: Schema.String },
  RequestedAnotherEmail: {},
  IdentifiedRoute: { route: LoginRoute },
  SucceededSignIn: {},
  StartedGoogle: {},
  FailedSignIn: { message: Schema.String },
});

type SignInFailure = SignInFailed | RpcClientError | Schema.SchemaError;

const messageOf = (failure: SignInFailure, fallback: string): string =>
  failure instanceof SignInFailed
    ? failure.unreachable
      ? SERVER_UNREACHABLE
      : failure.message.trim() || fallback
    : fallback;

const failedSignIn = (fallback: string) => (failure: SignInFailure) =>
  Effect.succeed(AuthFormMessage.FailedSignIn({ message: messageOf(failure, fallback) }));

class Identify extends Command.Service<Identify>()("auth/Identify", {
  args: { email: Schema.String },
  success: AuthFormMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ email }) =>
          Schema.decodeUnknownEffect(EmailAddress)(normalizeEmail(email)).pipe(
            Effect.flatMap((decoded) => shell.AuthIdentify({ email: decoded })),
            Effect.map((route) => AuthFormMessage.IdentifiedRoute({ route })),
            Effect.catch(failedSignIn("Could not sign in.")),
          ),
    ),
  );
}

class Authenticate extends Command.Service<Authenticate>()("auth/Authenticate", {
  args: { credentials: SignInCredentials },
  success: AuthFormMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ credentials }) =>
          shell
            .AuthAuthenticate({ credentials })
            .pipe(
              Effect.as(AuthFormMessage.SucceededSignIn()),
              Effect.catch(failedSignIn("Could not sign in.")),
            ),
    ),
  );
}

class BeginGoogle extends Command.Service<BeginGoogle>()("auth/BeginGoogle", {
  success: AuthFormMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell
          .AuthBeginGoogle()
          .pipe(
            Effect.as(AuthFormMessage.StartedGoogle()),
            Effect.catch(failedSignIn("Could not sign in.")),
          ),
    ),
  );
}

export const AuthFormNoDeps = Html.component({
  name: "AuthForm",
  props: Schema.Struct({ callbackError: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({
    step: AuthStep,
    busy: Busy,
    error: Schema.NullOr(Schema.String),
  }),
  message: AuthFormMessage,
  restore: false,
}).make({
  init: () => ({ step: { _tag: "Identifier" }, busy: "idle", error: null }),
  update: ($, message) => {
    const { step } = $.model;
    const start = (lane: "email" | "google") => $.evolve({ busy: lane, error: null });
    const startOver = $.evolve({ step: { _tag: "Identifier" }, busy: "idle", error: null });
    return AuthFormMessage.match(message, {
      ContinuedWithEmail: ({ email }) => start("email").run(Identify.make({ email })),
      RequestedGoogle: () => start("google").run(BeginGoogle.make()),
      SubmittedPassword: ({ password }) =>
        step._tag === "Password"
          ? start("email").run(
              Authenticate.make({
                credentials: { _tag: "Password", email: step.email, password },
              }),
            )
          : $.model,
      SubmittedCode: ({ code }) =>
        step._tag === "Otp"
          ? start("email").run(
              Authenticate.make({
                credentials: { _tag: "Otp", challengeId: step.challengeId, code },
              }),
            )
          : $.model,
      SubmittedRegistration: ({ name, password }) =>
        step._tag === "Registration"
          ? start("email").run(
              Authenticate.make({
                credentials: { _tag: "RegisterPassword", email: step.email, name, password },
              }),
            )
          : $.model,
      RequestedAnotherEmail: () => startOver,
      IdentifiedRoute: ({ route }) => $.evolve({ step: route, busy: "idle" }),
      SucceededSignIn: () => $.evolve({ busy: "idle" }),
      StartedGoogle: () => $.model,
      FailedSignIn: ({ message: error }) => $.evolve({ busy: "idle", error }),
    });
  },
  view: (h, model) => {
    const shown = model.error ?? h.props.callbackError;
    const { busy, step } = model;
    return h.div.class("flex flex-col gap-6").children(
      shown !== null &&
        Alert(h, { variant: "error" }).children(
          AlertTitle(h).children("Could not continue"),
          AlertDescription(h).children(shown),
        ),
      step._tag === "Identifier" &&
        IdentifierStep(h, {
          key: "identifier",
          props: { emailBusy: busy === "email", googleBusy: busy === "google" },
          onEmit: {
            Continued: ({ email }) => AuthFormMessage.ContinuedWithEmail({ email }),
            RequestedGoogle: () => AuthFormMessage.RequestedGoogle(),
          },
        }),
      step._tag === "Password" &&
        PasswordStep(h, {
          key: "password",
          props: { email: step.email, busy: busy === "email" },
          onEmit: {
            Submitted: ({ password }) => AuthFormMessage.SubmittedPassword({ password }),
            RequestedAnotherEmail: () => AuthFormMessage.RequestedAnotherEmail(),
          },
        }),
      step._tag === "Otp" &&
        OtpStep(h, {
          key: "otp",
          props: {
            email: step.email,
            developmentCode: step.developmentCode ?? null,
            busy: busy === "email",
          },
          onEmit: {
            Submitted: ({ code }) => AuthFormMessage.SubmittedCode({ code }),
            RequestedAnotherEmail: () => AuthFormMessage.RequestedAnotherEmail(),
          },
        }),
      step._tag === "Registration" &&
        RegistrationStep(h, {
          key: "registration",
          props: { email: step.email, busy: busy === "email" },
          onEmit: {
            Submitted: ({ name, password }) =>
              AuthFormMessage.SubmittedRegistration({ name, password }),
            RequestedAnotherEmail: () => AuthFormMessage.RequestedAnotherEmail(),
          },
        }),
    );
  },
});

export const AuthForm = AuthFormNoDeps.pipe(
  Component.provide([Identify.layer, Authenticate.layer, BeginGoogle.layer]),
);
