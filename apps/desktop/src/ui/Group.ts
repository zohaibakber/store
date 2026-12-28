import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

/** Buttons that act as one control. The hairline between them is the gap. */
export const Group = <M>(h: Html.H<M>) =>
  slot(
    h.div.attr("role", "group"),
    "group",
    "flex w-fit gap-px *:not-first:rounded-s-none *:not-last:rounded-e-none [&>:not(:first-child)_[data-slot=button]]:rounded-s-none [&>:not(:last-child)_[data-slot=button]]:rounded-e-none",
  );
