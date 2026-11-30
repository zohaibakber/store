import { Command, Component, Head, Router, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { AuthForm } from "@/auth/AuthForm";
import { AuthScreen, SERVER_UNREACHABLE } from "@/auth/AuthScreen";
import { Loading } from "@/components/Loading";
import { titleOf } from "@/domain/RouteMeta";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";
import { DeviceWorkspace } from "@/session/device-workspace";
import { Button } from "@/ui/Button";

const SignInPageMessage = UiSchema.TaggedEnum({
  ReceivedGoogleCallback: { callbackUrl: Schema.String },
  CompletedGoogleSignIn: { completed: Schema.Boolean },
  FailedGoogleSignIn: { message: Schema.String },
  ClickedContinueWithoutAccount: {},
});

const SignInPageEvents = UiSchema.TaggedEnum({
  RequestedSelectWorkspace: { active: DeviceWorkspace.fields.active },
});

const googleCallbacks = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.OAuthCallbacks().pipe(Stream.orDie)),
);

class CompleteGoogle extends Command.Service<CompleteGoogle>()("auth/CompleteGoogle", {
  args: { callbackUrl: Schema.String },
  success: SignInPageMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ callbackUrl }) =>
          shell.AuthCompleteGoogle({ callbackUrl }).pipe(
            Effect.map((snapshot) =>
              SignInPageMessage.CompletedGoogleSignIn({ completed: snapshot !== null }),
            ),
            Effect.catch((failure) =>
              Effect.succeed(
                SignInPageMessage.FailedGoogleSignIn({
                  message:
                    failure._tag === "SignInFailed"
                      ? failure.unreachable
                        ? SERVER_UNREACHABLE
                        : failure.message.trim() || "Google sign-in could not be completed."
                      : "Google sign-in could not be completed.",
                }),
              ),
            ),
          ),
    ),
  );
}

export const SignInPageNoDeps = Html.component({
  name: "SignInPage",
  props: Schema.Struct({
    route: AppRoute.subset(["SignIn"]),
    standalone: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ completing: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
  message: SignInPageMessage,
  events: SignInPageEvents,
  restore: false,
}).make({
  init: () => ({ completing: false, error: null }),
  update: ($, message) =>
    SignInPageMessage.match(message, {
      ReceivedGoogleCallback: ({ callbackUrl }) =>
        $.set({ completing: true, error: null }).run(CompleteGoogle.make({ callbackUrl })),
      CompletedGoogleSignIn: ({ completed }) =>
        completed ? $.model : $.evolve({ completing: false }),
      FailedGoogleSignIn: ({ message: error }) => $.set({ completing: false, error }),
      ClickedContinueWithoutAccount: () =>
        $.emit(SignInPageEvents.RequestedSelectWorkspace({ active: "local" })).run(
          Router.replace(AppRoute, AppRoute.Home()).pipe(Command.asNoop),
        ),
    }),
  subscriptions: () => [
    Subscription.make(
      "google-callbacks",
      googleCallbacks.pipe(
        Stream.map((callbackUrl) => SignInPageMessage.ReceivedGoogleCallback({ callbackUrl })),
      ),
    ),
  ],
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h, model) =>
    model.completing
      ? Loading(h, "Signing in")
      : AuthScreen(h, { standalone: h.props.standalone === true }).children(
          h.div
            .class("flex flex-col gap-6")
            .children(
              AuthForm(h, { key: "auth-form", props: { callbackError: model.error } }),
              h.div
                .class("flex flex-col items-center gap-2 text-center")
                .children(
                  Button(h, { variant: "ghost" })
                    .class("w-full")
                    .on("click", SignInPageMessage.ClickedContinueWithoutAccount())
                    .children("Continue without an account"),
                  h.p
                    .class("text-xs text-muted-foreground")
                    .children(
                      "Products, stock and sales stay on this device. Sign in later to sync them.",
                    ),
                ),
            ),
        ),
});

export const SignInPage = SignInPageNoDeps.pipe(Component.provide(CompleteGoogle.layer));
