import { InvoiceId, unauthenticatedWorkspace, WorkspaceSnapshot } from "@store/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DirectionProvider } from "effect/ui/kit";

import { Loading } from "@/components/Loading";
import { UNEXPECTED_FAILURE } from "@/inventory/errors";
import { SALE_ISSUED_TOAST_PREFIX } from "@/invoices/SaleState";
import { schemaStore } from "@/lib/kv";
import { preloadRoute, SignInPage } from "@/pages/lazy";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";
import { DeviceWorkspace } from "@/session/device-workspace";
import { SessionProvider } from "@/session/SessionProvider";
import { accessOf, deviceChangeOf, recordFor } from "@/session/WorkspaceSession";
import {
  AppUpdater,
  InstallUpdate,
  UPDATE_READY_TOAST_ID,
  UpdaterCommands,
} from "@/shell/AppUpdater";
import { ClockProvider } from "@/shell/ClockProvider";
import { RouteError } from "@/shell/RouteError";
import { CurrentAppRoute, RouteAdmission, RouteProvider } from "@/shell/RouteProvider";
import { ThemeCommands, ThemeProvider } from "@/shell/ThemeProvider";
import { Toasts } from "@/ui/Toast";
import { TooltipProvider } from "@/ui/Tooltip";

const Workspace = Component.lazy("Workspace", () =>
  import("@/workspace/Workspace").then((module) => module.Workspace),
);

const DEVICE_WORKSPACE_KEY = "store.device-workspace";
const decodeInvoiceId = Schema.decodeUnknownOption(InvoiceId);

const AppSession = UiSchema.TaggedEnum({
  Loading: {},
  Ready: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
});
type AppSession = typeof AppSession.Type;
type ReadySession = Extract<AppSession, { readonly _tag: "Ready" }>;

const AppMessage = UiSchema.TaggedEnum({
  ChangedSession: { snapshot: WorkspaceSnapshot },
  CompletedLoadSession: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
  RequestedSelectWorkspace: { active: DeviceWorkspace.fields.active },
  RequestedWitnessLocalCatalog: { state: DeviceWorkspace.fields.localCatalog },
  ClickedRestartToUpdate: {},
  ClickedRetryWorkspace: {},
  ClickedViewInvoice: { invoiceId: InvoiceId },
});

class LoadSession extends Command.Service<LoadSession>()("app/LoadSession", {
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const shell = yield* ShellClient;
      const devices = yield* schemaStore(DeviceWorkspace);
      return () =>
        Effect.all(
          {
            snapshot: shell
              .AuthSession()
              .pipe(
                Effect.orElseSucceed(() =>
                  unauthenticatedWorkspace({ isOnline: false, workspaceError: UNEXPECTED_FAILURE }),
                ),
              ),
            device: devices.readOrNull(DEVICE_WORKSPACE_KEY),
          },
          { concurrency: "unbounded" },
        ).pipe(Effect.map(AppMessage.CompletedLoadSession));
    }),
  );
}

class WriteDeviceWorkspace extends Command.Service<WriteDeviceWorkspace>()(
  "app/WriteDeviceWorkspace",
  { args: { device: DeviceWorkspace } },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(DeviceWorkspace),
      (devices) =>
        ({ device }) =>
          devices.write(DEVICE_WORKSPACE_KEY, device),
    ),
  );
}

class PreloadInitialRoute extends Command.Service<PreloadInitialRoute>()(
  "app/PreloadInitialRoute",
  { args: { route: AppRoute } },
) {
  static readonly layer = this.toLayer(({ route }) => Effect.promise(() => preloadRoute(route)));
}

const adopting = (
  snapshot: WorkspaceSnapshot,
  device: DeviceWorkspace | null,
  previous: WorkspaceSnapshot | null,
) => {
  const record = recordFor(device, deviceChangeOf({ _tag: "Session", snapshot }, previous));
  const session = AppSession.Ready({ snapshot, device: record ?? device });
  return {
    session,
    commands: record === null ? [] : [WriteDeviceWorkspace.make({ device: record })],
  };
};

const sessionChanges = ShellClient.stream((shell) => shell.SessionChanges());

const deviceChanged = (session: ReadySession, change: Parameters<typeof deviceChangeOf>[0]) =>
  recordFor(session.device, deviceChangeOf(change, session.snapshot));

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, now: Schema.Number }),
  model: Schema.Struct({ session: AppSession, workspaceAttempt: Schema.Number }),
  message: AppMessage,
  restore: false,
}).make({
  init: ($) =>
    $.set({ session: AppSession.Loading(), workspaceAttempt: 0 }).run(
      LoadSession.make(),
      PreloadInitialRoute.make({ route: $.props.route }),
    ),
  update: {
    ChangedSession: ($, { snapshot }) =>
      AppSession.match($.model.session, {
        Loading: () => $.model,
        Ready: ({ snapshot: previous, device }) => {
          const adopted = adopting(snapshot, device, previous);
          return $.evolve({ session: adopted.session }).run(...adopted.commands);
        },
      }),
    CompletedLoadSession: ($, { snapshot, device }) => {
      const adopted = adopting(snapshot, device, null);
      return $.evolve({ session: adopted.session }).run(...adopted.commands);
    },
    RequestedSelectWorkspace: ($, { active }) =>
      AppSession.match($.model.session, {
        Loading: () => $.model,
        Ready: (session) => {
          const record = deviceChanged(session, { _tag: "Selected", active });
          return record === null
            ? $.model
            : $.evolve({ session: AppSession.Ready({ ...session, device: record }) }).run(
                WriteDeviceWorkspace.make({ device: record }),
                Router.replace(AppRoute, AppRoute.Home()).pipe(Command.asNoop),
              );
        },
      }),
    RequestedWitnessLocalCatalog: ($, { state }) =>
      AppSession.match($.model.session, {
        Loading: () => $.model,
        Ready: (session) => {
          const record = deviceChanged(session, { _tag: "LocalCatalog", state });
          return record === null
            ? $.model
            : $.evolve({ session: AppSession.Ready({ ...session, device: record }) }).run(
                WriteDeviceWorkspace.make({ device: record }),
              );
        },
      }),
    ClickedRetryWorkspace: ($) => $.evolve({ workspaceAttempt: (n) => n + 1 }),
    ClickedRestartToUpdate: ($) => $.run(InstallUpdate.make()),
    ClickedViewInvoice: ($, { invoiceId }) =>
      $.run(
        Router.push(AppRoute, AppRoute.Invoice({ params: { invoiceId } })).pipe(Command.asNoop),
      ),
  },
  subscriptions: ({ model }) => [
    model.session._tag === "Ready" &&
      Subscription.make(
        "session",
        sessionChanges.pipe(Stream.map((snapshot) => AppMessage.ChangedSession({ snapshot }))),
      ),
  ],
  head: () => [Head.title("Tabaaq")],
  view: (h, model) =>
    Toasts(h, {
      children: [
        AppUpdater(h, {
          key: "updater",
          view: () =>
            AppSession.match(model.session, {
              Loading: () => Loading(h),
              Ready: ({ snapshot, device }) => {
                const scope = accessOf(device).inventoryScope(snapshot);
                const admission = RouteAdmission(h, {
                  key: "route-admission",
                  props: { snapshot, device },
                });
                if (scope === null) {
                  return h.div.class("contents").children(
                    admission,
                    SignInPage(h, {
                      key: "sign-in",
                      props: { route: AppRoute.SignIn(), standalone: true },
                      onEmit: {
                        RequestedSelectWorkspace: ({ active }) =>
                          AppMessage.RequestedSelectWorkspace({ active }),
                      },
                    }),
                  );
                }
                return h.div.class("contents").children(
                  admission,
                  SessionProvider(h, {
                    key: "session",
                    onEmit: {
                      RequestedSelectWorkspace: ({ active }) =>
                        AppMessage.RequestedSelectWorkspace({ active }),
                      RequestedWitnessLocalCatalog: ({ state }) =>
                        AppMessage.RequestedWitnessLocalCatalog({ state }),
                    },
                    props: { snapshot, device },
                    view: () =>
                      Workspace(h, {
                        key: `${scope.organizationId}:${scope.userId}:${model.workspaceAttempt}`,
                        props: { scope },
                        fallback: (result) =>
                          result._tag === "Failure"
                            ? RouteError(h, {
                                error: Cause.squash(result.cause),
                                onRetry: AppMessage.ClickedRetryWorkspace(),
                              })
                            : Loading(h),
                      }),
                  }),
                );
              },
            }),
        }),
      ],
      controls: (toast) => {
        if (toast.id === UPDATE_READY_TOAST_ID) {
          return {
            action: { label: "Restart", onClick: AppMessage.ClickedRestartToUpdate() },
            dismissLabel: "Later",
          };
        }
        if (toast.id?.startsWith(SALE_ISSUED_TOAST_PREFIX) !== true) return undefined;
        return Option.match(decodeInvoiceId(toast.id.slice(SALE_ISSUED_TOAST_PREFIX.length)), {
          onNone: () => undefined,
          onSome: (invoiceId) => ({
            action: { label: "View", onClick: AppMessage.ClickedViewInvoice({ invoiceId }) },
          }),
        });
      },
    }),
});

export const App = Component.provide(AppNoDeps, [
  { provider: RouteProvider, props: (props) => ({ initial: props.route }) },
  ThemeProvider,
  { provider: ClockProvider, props: (props) => ({ now: props.now }) },
  { provider: DirectionProvider, props: () => ({ direction: "ltr" as const }) },
  { provider: TooltipProvider, props: () => ({}) },
  LoadSession.layer,
  WriteDeviceWorkspace.layer,
  PreloadInitialRoute.layer,
  CurrentAppRoute.layer,
  ...ThemeCommands,
  ...UpdaterCommands,
]);
