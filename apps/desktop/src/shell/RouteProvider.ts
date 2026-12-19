import { WorkspaceSnapshot } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AppRoute, appPathOf } from "@/routes";
import { DeviceWorkspace } from "@/session/device-workspace";
import { accessOf } from "@/session/WorkspaceSession";

const RouteProviderMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
});

export const RouteProvider = Html.component({
  name: "RouteProvider",
  props: Schema.Struct({ initial: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: RouteProviderMessage,
  shares: {
    value: ({ model }) => model.route,
    schema: AppRoute,
    receives: [],
  },
  restore: false,
}).make({
  init: ($) => ({ route: $.props.initial }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      RouteProviderMessage.ChangedRoute({ route }),
    ),
  ],
});

export class CurrentAppRoute extends Command.Service<CurrentAppRoute>()("route/CurrentAppRoute", {
  success: AppRoute,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) => () =>
        Router.currentRoute(AppRoute).pipe(Effect.provideService(Router.Router, router)),
    ),
  );
}

const RouteAdmissionMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ChangedSession: {},
  LoadedCurrentRoute: { route: AppRoute },
});

const redirectFor = (
  route: AppRoute,
  snapshot: WorkspaceSnapshot,
  device: DeviceWorkspace | null,
) => {
  const verdict = accessOf(device).admit({
    location: { pathname: appPathOf(route) },
    snapshot,
  });
  return verdict._tag === "Allow"
    ? []
    : [
        Router.replace(AppRoute, verdict.to === "/" ? AppRoute.Home() : AppRoute.SignIn()).pipe(
          Command.asNoop,
        ),
      ];
};

export const RouteAdmission = Html.component({
  name: "RouteAdmission",
  props: Schema.Struct({
    snapshot: WorkspaceSnapshot,
    device: Schema.NullOr(DeviceWorkspace),
  }),
  model: Schema.Null,
  message: RouteAdmissionMessage,
  reads: {
    route: {
      provider: RouteProvider,
      onChange: (route) => RouteAdmissionMessage.ChangedRoute({ route }),
    },
  },
  restore: false,
}).make({
  init: ($) =>
    $.set(null).run(
      CurrentAppRoute.make().pipe(
        Command.map((route) => RouteAdmissionMessage.LoadedCurrentRoute({ route })),
      ),
    ),
  onPropsChange: () => RouteAdmissionMessage.ChangedSession(),
  update: {
    ChangedRoute: ($, { route }) =>
      $.set(null).run(...redirectFor(route, $.props.snapshot, $.props.device)),
    ChangedSession: ($) =>
      $.set(null).run(...redirectFor($.reads.route, $.props.snapshot, $.props.device)),
    LoadedCurrentRoute: ($, { route }) =>
      $.set(null).run(...redirectFor(route, $.props.snapshot, $.props.device)),
  },
  view: (h) => h.span.class("hidden"),
});
