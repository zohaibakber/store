import { Command, Component, Head, Router, Subscription, UiSchema, UiStruct } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { unauthenticatedWorkspace, WorkspaceSnapshot } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Loading } from "@/components/Loading";
import { ResolvedTheme, resolveTheme, ThemePreference } from "@/domain/Theme";
import { UNEXPECTED_FAILURE } from "@/inventory/errors";
import { SignInPage } from "@/pages/lazy";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";
import { DeviceWorkspace } from "@/session/device-workspace";
import { SessionProvider } from "@/session/SessionProvider";
import { accessOf, deviceChangeOf, recordFor } from "@/session/WorkspaceSession";
import { Workspace } from "@/workspace/Workspace";

const DEVICE_WORKSPACE_KEY = "store.device-workspace";
const THEME_PREFERENCE_KEY = "store-electron-theme";
const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";
const LIGHT_SCHEME = "(prefers-color-scheme: light)";

const AppSession = UiSchema.TaggedEnum({
  Loading: {},
  Ready: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
});
type AppSession = typeof AppSession.Type;
type ReadySession = Extract<AppSession, { readonly _tag: "Ready" }>;

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedSession: { snapshot: WorkspaceSnapshot },
  ChangedSystemTheme: { theme: ResolvedTheme },
  CompletedLoadSession: { snapshot: WorkspaceSnapshot, device: Schema.NullOr(DeviceWorkspace) },
  CompletedLoadThemePreference: { preference: ThemePreference },
});

class LoadSession extends Command.Service<LoadSession>()("app/LoadSession", {
  args: {},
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

class LoadThemePreference extends Command.Service<LoadThemePreference>()(
  "app/LoadThemePreference",
  { args: {}, success: AppMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const preferences = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        ThemePreference,
      );
      return () =>
        preferences.get(THEME_PREFERENCE_KEY).pipe(
          Effect.map(Option.getOrElse(() => DEFAULT_THEME_PREFERENCE)),
          Effect.orElseSucceed(() => DEFAULT_THEME_PREFERENCE),
          Effect.map((preference) => AppMessage.CompletedLoadThemePreference({ preference })),
        );
    }),
  );
}

class WriteDeviceWorkspace extends Command.Service<WriteDeviceWorkspace>()(
  "app/WriteDeviceWorkspace",
  { args: { device: DeviceWorkspace }, success: Schema.Void },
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

class SyncNativeTheme extends Command.Service<SyncNativeTheme>()("app/SyncNativeTheme", {
  args: { source: ThemePreference },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ source }) =>
          Effect.ignore(shell.ThemeSetSource({ source })),
    ),
  );
}

const ApplyTheme = Command.make("ApplyTheme", { args: { theme: ResolvedTheme } }, ({ theme }) =>
  Effect.sync(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    root.style.colorScheme = theme;
    return Component.noop;
  }),
);

const redirectsFor = (route: AppRoute, session: ReadySession) => {
  const verdict = accessOf(session.device).admit({
    location: { pathname: AppRoute.printPath(route) },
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
      ...(record === null
        ? []
        : [WriteDeviceWorkspace.make({ device: record }).pipe(Command.asNoop)]),
      ...redirectsFor(route, session),
    ],
  };
};

const sessionChanges = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.SessionChanges().pipe(Stream.orDie)),
);

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({
    route: AppRoute,
    session: AppSession,
    theme: Schema.Struct({ preference: ThemePreference, system: ResolvedTheme }),
  }),
  message: AppMessage,
}).make({
  init: ($) =>
    $.set({
      route: $.props.route,
      session: AppSession.Loading(),
      theme: { preference: DEFAULT_THEME_PREFERENCE, system: "dark" },
    }).run(LoadSession.make(), LoadThemePreference.make()),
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
      CompletedLoadThemePreference: ({ preference }) =>
        $.evolve({ theme: UiStruct.evolve({ preference }) }).run(
          ApplyTheme.make({ theme: resolveTheme(preference, $.model.theme.system) }),
          SyncNativeTheme.make({ source: preference }).pipe(Command.asNoop),
        ),
      ChangedSystemTheme: ({ theme }) =>
        $.evolve({ theme: UiStruct.evolve({ system: theme }) }).run(
          ApplyTheme.make({ theme: resolveTheme($.model.theme.preference, theme) }),
        ),
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    HtmlSubscription.onMediaQuery(LIGHT_SCHEME, (light) =>
      AppMessage.ChangedSystemTheme({ theme: light ? "light" : "dark" }),
    ),
    model.session._tag === "Ready" &&
      Subscription.make(
        "session",
        sessionChanges.pipe(Stream.map((snapshot) => AppMessage.ChangedSession({ snapshot }))),
      ),
  ],
  head: () => [Head.title("Tabaaq")],
  view: (h, model) =>
    AppSession.match(model.session, {
      Loading: () => Loading(h),
      Ready: ({ snapshot, device }) => {
        const scope = accessOf(device).inventoryScope(snapshot);
        if (scope === null) {
          return SignInPage(h, { key: "sign-in", props: { route: AppRoute.SignIn() } });
        }
        return SessionProvider(h, {
          key: "session",
          props: { snapshot, device },
          view: () =>
            Workspace(h, {
              key: `${scope.organizationId}:${scope.userId}`,
              props: { scope, route: model.route },
            }),
        });
      },
    }),
});

export const App = AppNoDeps.pipe(
  Component.provide([
    LoadSession.layer,
    LoadThemePreference.layer,
    WriteDeviceWorkspace.layer,
    SyncNativeTheme.layer,
  ]),
);
