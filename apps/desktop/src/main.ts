import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "@/styles.css";
import * as BrowserKeyValueStore from "@effect/platform-browser/BrowserKeyValueStore";
import { DevTools } from "@effect/ui-devtools";
import * as Clock from "effect/Clock";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Query, Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";

import { App } from "@/App";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";

if (__SENTRY_DSN__) void import("@sentry/electron/renderer").then(({ init }) => init({}));

const root = document.getElementById("root")!;

const devToolsEnabled = import.meta.env.DEV && import.meta.env.VITE_UI_DEVTOOLS === "1";

const props = Effect.zipWith(Router.props(AppRoute), Clock.currentTimeMillis, ({ route }, now) => ({
  route,
  now,
}));

const Main = BrowserHost.mount(App, props, root, {
  fallback: (_failure, h) =>
    h.main
      .class("p-4 text-sm")
      .children(h.p("Tabaaq could not start. Reopen the app to try again.")),
}).pipe(
  Layer.provide([
    BrowserRouter.layerHash({ routes: AppRoute, warnOnUnload: false }),
    Query.layer(),
    ShellClient.layer,
    SecureRandom.layerWebCrypto,
    BrowserKeyValueStore.layerLocalStorage,
    devToolsEnabled ? DevTools.layer({ position: "BottomRight" }) : Layer.empty,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
