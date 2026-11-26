import { Command, Component, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

import { ResolvedTheme, resolveTheme, ThemePreference } from "@/domain/Theme";
import { ShellClient } from "@/platform/ShellClient";

const THEME_PREFERENCE_KEY = "store-electron-theme";
const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";
const LIGHT_SCHEME = "(prefers-color-scheme: light)";

export const ThemeProviderMessage = UiSchema.TaggedEnum({
  ChangedSystemTheme: { theme: ResolvedTheme },
  CompletedLoadThemePreference: { preference: ThemePreference },
  RequestedThemePreference: { preference: ThemePreference },
});

export class LoadThemePreference extends Command.Service<LoadThemePreference>()(
  "theme/LoadThemePreference",
  { args: {}, success: ThemeProviderMessage },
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
          Effect.map((preference) =>
            ThemeProviderMessage.CompletedLoadThemePreference({ preference }),
          ),
        );
    }),
  );
}

export class SaveThemePreference extends Command.Service<SaveThemePreference>()(
  "theme/SaveThemePreference",
  { args: { preference: ThemePreference }, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const preferences = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        ThemePreference,
      );
      return ({ preference }) => Effect.ignore(preferences.set(THEME_PREFERENCE_KEY, preference));
    }),
  );
}

export class SyncNativeTheme extends Command.Service<SyncNativeTheme>()("theme/SyncNativeTheme", {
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

const SharedTheme = Schema.Struct({ preference: ThemePreference, resolved: ResolvedTheme });

export const ThemeProvider = Html.component({
  name: "ThemeProvider",
  model: Schema.Struct({ preference: ThemePreference, system: ResolvedTheme }),
  message: ThemeProviderMessage,
  shares: {
    value: ({ model }) => ({
      preference: model.preference,
      resolved: resolveTheme(model.preference, model.system),
    }),
    schema: SharedTheme,
    receives: ["RequestedThemePreference"],
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ preference: DEFAULT_THEME_PREFERENCE, system: "dark" }).run(LoadThemePreference.make()),
  update: ($, message) =>
    ThemeProviderMessage.match(message, {
      ChangedSystemTheme: ({ theme }) =>
        $.evolve({ system: theme }).run(
          ApplyTheme.make({ theme: resolveTheme($.model.preference, theme) }),
        ),
      CompletedLoadThemePreference: ({ preference }) =>
        $.evolve({ preference }).run(
          ApplyTheme.make({ theme: resolveTheme(preference, $.model.system) }),
          SyncNativeTheme.make({ source: preference }).pipe(Command.asNoop),
        ),
      RequestedThemePreference: ({ preference }) =>
        preference === $.model.preference
          ? $.model
          : $.evolve({ preference }).run(
              ApplyTheme.make({ theme: resolveTheme(preference, $.model.system) }),
              SaveThemePreference.make({ preference }).pipe(Command.asNoop),
              SyncNativeTheme.make({ source: preference }).pipe(Command.asNoop),
            ),
    }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(LIGHT_SCHEME, (light) =>
      ThemeProviderMessage.ChangedSystemTheme({ theme: light ? "light" : "dark" }),
    ),
  ],
});

export const ThemeCommands = [
  LoadThemePreference.layer,
  SaveThemePreference.layer,
  SyncNativeTheme.layer,
] as const;
