import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export const Kbd = <M>(h: Html.H<M>) =>
  slot(
    h.kbd,
    "kbd",
    "pointer-events-none inline-flex h-5 min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none",
  );

export const KbdGroup = <M>(h: Html.H<M>) =>
  slot(h.kbd, "kbd-group", "inline-flex items-center gap-1");
