import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Checkbox as KitCheckbox, type CheckboxEvents, type CheckboxProps } from "effect/ui/kit";

import { slot } from "@/ui/Slot";

export interface CheckboxOptions<M> extends View.Child.Options<CheckboxProps, CheckboxEvents, M> {
  readonly element?:
    | Html.Element<M, never, Html.EventsOf<"button">, HTMLButtonElement, "button">
    | undefined;
}

const mark = <M>(h: Html.H<M>, path: string) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      class: "size-3",
      fill: "none",
      height: "24",
      stroke: "currentColor",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-width": "3",
      viewBox: "0 0 24 24",
      width: "24",
      xmlns: "http://www.w3.org/2000/svg",
    })
    .children(h.path.attr("d", path));

export const Checkbox = <M>(h: Html.H<M>, options: CheckboxOptions<M>) => {
  const { element, ...child } = options;
  return KitCheckbox(h, {
    ...child,
    view: (checkbox) =>
      slot(
        checkbox.root(element ?? h.button),
        "checkbox",
        "touch-target focus-ring relative flex size-4 shrink-0 items-center justify-center rounded-sm border border-input bg-background aria-invalid:border-destructive data-disabled:cursor-not-allowed data-disabled:opacity-64",
      ).children(
        slot(
          checkbox.indicator(h.span),
          "checkbox-indicator",
          "absolute -inset-px flex items-center justify-center rounded-sm text-primary-foreground data-indeterminate:bg-primary data-checked:bg-primary data-unchecked:hidden",
        ).children(
          checkbox.indeterminate
            ? mark(h, "M5.252 12h13.496")
            : mark(h, "M5.252 12.7 10.2 18.63 18.748 5.37"),
        ),
      ),
  });
};
