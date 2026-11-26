import * as Schema from "effect/Schema";

import { ThemeSource } from "@/host/shell-rpcs";

export const ThemePreference = ThemeSource;
export type ThemePreference = typeof ThemePreference.Type;

export const ResolvedTheme = Schema.Literals(["dark", "light"]);
export type ResolvedTheme = typeof ResolvedTheme.Type;

export const resolveTheme = (preference: ThemePreference, system: ResolvedTheme): ResolvedTheme =>
  preference === "system" ? system : preference;
