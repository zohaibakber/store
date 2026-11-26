import { Command, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { classifyUpdateFailure, updateFailureMessage, type UpdaterEvent } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { UpdaterEventSchema } from "@/host/shell-rpcs";
import { ShellClient } from "@/platform/ShellClient";
import { Toast, ToastProvider } from "@/ui/Toast";

export const UPDATE_READY_TOAST_ID = "app-update-ready";
const UPDATE_CHECK_TOAST_ID = "app-update-check";
const CHECK_RESULT_TIMEOUT = 5000;

const OFFLINE = "Tabaaq will check for updates when you're back online.";

const AppUpdaterMessage = UiSchema.TaggedEnum({
  ReceivedUpdaterEvent: { event: UpdaterEventSchema },
  FailedUpdaterCheck: { message: Schema.String },
  CompletedUpdaterCheck: {},
  RequestedCheckForUpdate: {},
});

export class RequestUpdaterCheck extends Command.Service<RequestUpdaterCheck>()(
  "updater/RequestUpdaterCheck",
  { args: {}, success: AppUpdaterMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell.UpdaterCheck().pipe(
          Effect.as(AppUpdaterMessage.CompletedUpdaterCheck()),
          Effect.catch((error) =>
            Effect.succeed(AppUpdaterMessage.FailedUpdaterCheck({ message: error.message })),
          ),
        ),
    ),
  );
}

export class InstallUpdate extends Command.Service<InstallUpdate>()("updater/InstallUpdate", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.UpdaterInstall())),
  );
}

const settlesCheck = (event: UpdaterEvent): boolean => {
  switch (event.type) {
    case "available":
    case "downloaded":
    case "not-available":
    case "error":
      return true;
    case "checking":
    case "progress":
      return false;
  }
};

const checkToastFor = (event: UpdaterEvent) => {
  switch (event.type) {
    case "available":
      return Toast.update(UPDATE_CHECK_TOAST_ID, {
        description: `Version ${event.version} is downloading in the background. You can keep working.`,
        timeout: CHECK_RESULT_TIMEOUT,
        title: "Update available",
        type: "info",
      });
    case "not-available":
      return Toast.update(UPDATE_CHECK_TOAST_ID, {
        description: `Version ${__APP_VERSION__} is the latest.`,
        timeout: CHECK_RESULT_TIMEOUT,
        title: "You're up to date",
        type: "success",
      });
    case "error":
      return event.failure === "network"
        ? offlineToast()
        : Toast.update(UPDATE_CHECK_TOAST_ID, {
            description: event.message,
            priority: event.retrying ? "low" : "high",
            timeout: CHECK_RESULT_TIMEOUT,
            title: event.retrying ? "Update check delayed" : "Update check failed",
            type: event.retrying ? "info" : "error",
          });
    case "downloaded":
    case "checking":
    case "progress":
      return Toast.close(UPDATE_CHECK_TOAST_ID);
  }
};

const offlineToast = () =>
  Toast.update(UPDATE_CHECK_TOAST_ID, {
    description: OFFLINE,
    timeout: CHECK_RESULT_TIMEOUT,
    title: "You're offline",
    type: "info",
  });

const rejectedCheckToast = (message: string) => {
  const offline = classifyUpdateFailure(message) === "network";
  return offline
    ? offlineToast()
    : Toast.update(UPDATE_CHECK_TOAST_ID, {
        description: updateFailureMessage(message),
        priority: "high",
        timeout: CHECK_RESULT_TIMEOUT,
        title: "Update check failed",
        type: "error",
      });
};

const updateReadyToast = (version: string) =>
  Toast.success({
    description: `Version ${version} installs when you restart Tabaaq.`,
    id: UPDATE_READY_TOAST_ID,
    timeout: 0,
    title: "Update ready",
  });

const toastsFor = (event: UpdaterEvent, checking: boolean) =>
  event.type === "downloaded"
    ? [Toast.close(UPDATE_CHECK_TOAST_ID), updateReadyToast(event.version)]
    : checking && settlesCheck(event)
      ? [checkToastFor(event)]
      : [];

const updaterEvents = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.UpdaterEvents().pipe(Stream.orDie)),
);

export const AppUpdater = Html.component({
  name: "AppUpdater",
  model: Schema.Struct({ checking: Schema.Boolean }),
  message: AppUpdaterMessage,
  shares: { value: () => ({}), schema: Schema.Struct({}), receives: ["RequestedCheckForUpdate"] },
  restore: false,
}).make({
  init: () => ({ checking: false }),
  update: ($, message) =>
    AppUpdaterMessage.match(message, {
      RequestedCheckForUpdate: () =>
        !import.meta.env.PROD || $.model.checking
          ? $.model
          : $.evolve({ checking: true })
              .send(
                ToastProvider,
                Toast.loading({
                  id: UPDATE_CHECK_TOAST_ID,
                  timeout: 0,
                  title: "Checking for updates…",
                }),
              )
              .run(RequestUpdaterCheck.make()),
      FailedUpdaterCheck: ({ message }) =>
        $.model.checking
          ? $.evolve({ checking: false }).send(ToastProvider, rejectedCheckToast(message))
          : $.model,
      CompletedUpdaterCheck: () => $.model,
      ReceivedUpdaterEvent: ({ event }) => {
        const next = $.evolve({ checking: $.model.checking && !settlesCheck(event) });
        const [first, second] = toastsFor(event, $.model.checking);
        if (first === undefined) return next;
        const sent = next.send(ToastProvider, first);
        return second === undefined ? sent : sent.send(ToastProvider, second);
      },
    }),
  subscriptions: () => [
    import.meta.env.PROD &&
      Subscription.make(
        "updater",
        updaterEvents.pipe(
          Stream.map((event) => AppUpdaterMessage.ReceivedUpdaterEvent({ event })),
        ),
      ),
  ],
});

export const UpdaterCommands = [RequestUpdaterCheck.layer, InstallUpdate.layer] as const;

export const AppUpdaterRequests = AppUpdaterMessage;
