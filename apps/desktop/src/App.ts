import { InvoiceId, unauthenticatedWorkspace, WorkspaceSnapshot } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loading } from "@/components/Loading";
import { UNEXPECTED_FAILURE } from "@/inventory/errors";
import { SALE_ISSUED_TOAST_PREFIX } from "@/invoices/SaleState";
import { preloadRoute, SignInPage } from "@/pages/lazy";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute, appPathOf } from "@/routes";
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
import { ThemeCommands, ThemeProvider } from "@/shell/ThemeProvider";
import { Toasts } from "@/ui/Toast";
import { TooltipProvider } from "@/ui/Tooltip";
import { Workspace } from "@/workspace/Workspace";

const DEVICE_WORKSPACE_KEY = "store.device-workspace";

const AppSession = UiSchema.TaggedEnum({
  Loading: {},
  Ready: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
});
type AppSession = typeof AppSession.Type;
type ReadySession = Extract<AppSession, { readonly _tag: "Ready" }>;

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedSession: { snapshot: WorkspaceSnapshot },
  CompletedLoadSession: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
  RequestedSelectWorkspace: { active: DeviceWorkspace.fields.active },
  RequestedWitnessLocalCatalog: { state: DeviceWorkspace.fields.localCatalog },
  ClickedRestartToUpdate: {},
  ClickedViewInvoice: { invoiceId: InvoiceId },
});

class LoadSession extends Command.Service<LoadSession>()("app/LoadSession", {
  success: AppMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const shell = yield* ShellClient;
      const devices = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        DeviceWorkspace,
      );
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
            device: devices.get(DEVICE_WORKSPACE_KEY).pipe(
              Effect.map(Option.getOrNull),
              Effect.orElseSucceed(() => null),
            ),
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
    Effect.gen(function* () {
      const devices = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        DeviceWorkspace,
      );
      return ({ device }) => Effect.ignore(devices.set(DEVICE_WORKSPACE_KEY, device));
    }),
  );
}

class PreloadInitialRoute extends Command.Service<PreloadInitialRoute>()(
  "app/PreloadInitialRoute",
  { args: { route: AppRoute } },
) {
  static readonly layer = this.toLayer(({ route }) => Effect.promise(() => preloadRoute(route)));
}

const redirectsFor = (route: AppRoute, session: ReadySession) => {
  const verdict = accessOf(session.device).admit({
    location: { pathname: appPathOf(route) },
    snapshot: session.snapshot,
  });
  return verdict._tag === "Allow"
    ? []
    : [
        Router.replace(AppRoute, verdict.to === "/" ? AppRoute.Home() : AppRoute.SignIn()).pipe(
          Command.asNoop,
        ),
      ];
};

const adopting = (
  route: AppRoute,
  snapshot: WorkspaceSnapshot,
  device: DeviceWorkspace | null,
  previous: WorkspaceSnapshot | null,
) => {
  const record = recordFor(device, deviceChangeOf({ _tag: "Session", snapshot }, previous));
  const session = AppSession.Ready({ snapshot, device: record ?? device });
  return {
    session,
    commands: [
      ...(record === null ? [] : [WriteDeviceWorkspace.make({ device: record })]),
      ...redirectsFor(route, session),
    ],
  };
};

const sessionChanges = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.SessionChanges().pipe(Stream.orDie)),
);

const deviceChanged = (session: ReadySession, change: Parameters<typeof deviceChangeOf>[0]) =>
  recordFor(session.device, deviceChangeOf(change, session.snapshot));

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, now: Schema.Number }),
  model: Schema.Struct({ route: AppRoute, session: AppSession }),
  message: AppMessage,
}).make({
  init: ($) =>
    $.set({ route: $.props.route, session: AppSession.Loading() }).run(
      LoadSession.make(),
      PreloadInitialRoute.make({ route: $.props.route }),
    ),
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) =>
        AppSession.match($.model.session, {
          Loading: () => $.evolve({ route }),
          Ready: (session) => $.evolve({ route }).run(...redirectsFor(route, session)),
        }),
      ChangedSession: ({ snapshot }) =>
        AppSession.match($.model.session, {
          Loading: () => $.model,
          Ready: ({ snapshot: previous, device }) => {
            const adopted = adopting($.model.route, snapshot, device, previous);
            return $.evolve({ session: adopted.session }).run(...adopted.commands);
          },
        }),
      CompletedLoadSession: ({ snapshot, device }) => {
        const adopted = adopting($.model.route, snapshot, device, null);
        return $.evolve({ session: adopted.session }).run(...adopted.commands);
      },
      RequestedSelectWorkspace: ({ active }) =>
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
      RequestedWitnessLocalCatalog: ({ state }) =>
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
      ClickedRestartToUpdate: () => $.run(InstallUpdate.make()),
      ClickedViewInvoice: ({ invoiceId }) =>
        $.run(
          Router.push(AppRoute, AppRoute.Invoice({ params: { invoiceId } })).pipe(Command.asNoop),
        ),
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    model.session._tag === "Ready" &&
      Subscription.make(
        "session",
        sessionChanges.pipe(Stream.map((snapshot) => AppMessage.ChangedSession({ snapshot }))),
      ),
  ],
  head: () => [Head.title("Tabaaq")],
  view: (h, model) =>
    TooltipProvider(h, {
      key: "tooltips",
      props: {},
      view: () =>
        Toasts(h, {
          children: [
            ThemeProvider(h, {
              key: "theme",
              view: () =>
                ClockProvider(h, {
                  key: "clock",
                  props: { now: h.props.now },
                  view: () =>
                    AppUpdater(h, {
                      key: "updater",
                      view: () =>
                        AppSession.match(model.session, {
                          Loading: () => Loading(h),
                          Ready: ({ snapshot, device }) => {
                            const scope = accessOf(device).inventoryScope(snapshot);
                            if (scope === null) {
                              return SignInPage(h, {
                                key: "sign-in",
                                props: { route: AppRoute.SignIn(), standalone: true },
                                onEmit: {
                                  RequestedSelectWorkspace: ({ active }) =>
                                    AppMessage.RequestedSelectWorkspace({ active }),
                                },
                              });
                            }
                            return SessionProvider(h, {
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
                                  key: `${scope.organizationId}:${scope.userId}`,
                                  props: { scope, route: model.route },
                                }),
                            });
                          },
                        }),
                    }),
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
            return Option.match(
              Schema.decodeUnknownOption(InvoiceId)(
                toast.id.slice(SALE_ISSUED_TOAST_PREFIX.length),
              ),
              {
                onNone: () => undefined,
                onSome: (invoiceId) => ({
                  action: { label: "View", onClick: AppMessage.ClickedViewInvoice({ invoiceId }) },
                }),
              },
            );
          },
        }),
    }),
});

export const App = AppNoDeps.pipe(
  Component.provide([
    LoadSession.layer,
    WriteDeviceWorkspace.layer,
    PreloadInitialRoute.layer,
    ...ThemeCommands,
    ...UpdaterCommands,
  ]),
);
