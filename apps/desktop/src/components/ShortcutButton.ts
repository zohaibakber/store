import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";

import { Button, type ButtonOptions } from "@/ui/Button";
import { Kbd } from "@/ui/Kbd";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

export const ShortcutButton = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: ButtonOptions & {
    readonly disabled?: boolean;
    readonly key: string;
    readonly label: string;
    readonly shortcut: string;
    readonly onClick: M;
    readonly children: C;
  },
) => {
  const { children, disabled = false, key, label, onClick, shortcut, ...variants } = options;
  return Tooltip(h, {
    key,
    props: {},
    view: (tooltip) =>
      h.span.class("contents").children(
        tooltip
          .trigger(
            Button(h, { size: "sm", ...variants })
              .attr("aria-keyshortcuts", shortcut)
              .disabled(disabled)
              .on("click", onClick),
          )
          .children(children),
        TooltipPopup(h, tooltip, {
          children: [
            h.span
              .class("inline-flex items-center gap-2")
              .children(label, Kbd(h).children(shortcut)),
          ],
        }),
      ),
  });
};
