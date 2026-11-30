import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "@/styles.css";
import * as BrowserKeyValueStore from "@effect/platform-browser/BrowserKeyValueStore";
import { Query, Router } from "@effect/ui";
import { DevTools } from "@effect/ui-devtools";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { App } from "@/App";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";

if (__SENTRY_DSN__) void import("@sentry/electron/renderer").then(({ init }) => init({}));

const root = document.getElementById("root")!;

const Main = BrowserHost.mount(App, Router.props(AppRoute), root, {
  fallback: (_failure, h) =>
    h.main
      .class("p-4 text-sm")
      .children(h.p("Tabaaq could not start. Reopen the app to try again.")),
}).pipe(
  Layer.provide([
    BrowserRouter.layerHash({ routes: AppRoute }),
    Query.layer(),
    ShellClient.layer,
    SecureRandom.layerWebCrypto,
    BrowserKeyValueStore.layerLocalStorage,
    import.meta.env.DEV ? DevTools.layer({ position: "BottomRight" }) : Layer.empty,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
