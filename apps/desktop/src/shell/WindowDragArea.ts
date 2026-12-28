import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

/** An invisible strip across the top of the parent that moves the window. */
export const WindowDragArea = <M>(h: Html.H<M>) =>
  slot(
    h.div.attr("aria-hidden", "true"),
    "window-drag-area",
    "window-drag absolute inset-x-0 top-0 h-12",
  );
