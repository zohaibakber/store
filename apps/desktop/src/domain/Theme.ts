import { ComputerIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { ThemeSource } from "@/host/shell-rpcs";

export const ThemePreference = ThemeSource;
export type ThemePreference = typeof ThemePreference.Type;

export const ResolvedTheme = Schema.Literals(["dark", "light"]);
export type ResolvedTheme = typeof ResolvedTheme.Type;

export const resolveTheme = (preference: ThemePreference, system: ResolvedTheme): ResolvedTheme =>
  preference === "system" ? system : preference;

export const THEME_OPTIONS = [
  { value: "system", label: "System", icon: ComputerIcon },
  { value: "light", label: "Light", icon: Sun03Icon },
  { value: "dark", label: "Dark", icon: Moon02Icon },
] as const satisfies ReadonlyArray<{
  readonly value: ThemePreference;
  readonly label: string;
  readonly icon: unknown;
}>;
