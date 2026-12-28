import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export const Spinner = <M>(h: Html.H<M>) =>
  slot(
    h
      .el("svg")
      .attrs({
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        xmlns: "http://www.w3.org/2000/svg",
        role: "status",
      })
      .children(
        h.el("circle").attrs({ cx: "12", cy: "12", r: "9.5", opacity: "0.1", "stroke-width": "2" }),
        h.el("circle").attrs({
          cx: "12",
          cy: "12",
          r: "9.5",
          "stroke-width": "2",
          "stroke-linecap": "round",
          "stroke-dasharray": "42 150",
        }),
      ),
    "spinner",
    "size-4 animate-spin",
  );
