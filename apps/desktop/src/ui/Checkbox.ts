import type { View } from "@effect/ui";
import { Checkbox as KitCheckbox, type CheckboxEvents, type CheckboxProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export interface CheckboxOptions<M> extends View.Child.Options<CheckboxProps, CheckboxEvents, M> {
  readonly element?:
    | Html.Element<M, never, Html.EventsOf<"button">, HTMLButtonElement, "button">
    | undefined;
}

const mark = <M>(h: Html.H<M>, path: string) =>
  h
    .el("svg")
    .attrs({
      "aria-hidden": "true",
      class: "size-3.5 sm:size-3",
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
    .children(h.el("path").attr("d", path));

export const Checkbox = <M>(h: Html.H<M>, options: CheckboxOptions<M>) => {
  const { element, ...child } = options;
  return KitCheckbox(h, {
    ...child,
    view: (checkbox) =>
      slot(
        checkbox.root(element ?? h.button),
        "checkbox",
        "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-[.25rem] border border-input bg-background shadow-xs/5 ring-ring transition-shadow outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[3px] not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48 sm:size-4 dark:not-data-checked:bg-input/32 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:aria-invalid:ring-destructive/24 data-disabled:cursor-not-allowed data-disabled:opacity-64 [[data-disabled],[data-checked],[aria-invalid]]:shadow-none",
      ).children(
        slot(
          checkbox.indicator(h.span),
          "checkbox-indicator",
          "absolute -inset-px flex items-center justify-center rounded-[.25rem] text-primary-foreground data-indeterminate:text-foreground data-checked:bg-primary data-unchecked:hidden",
        ).children(
          checkbox.indeterminate
            ? mark(h, "M5.252 12h13.496")
            : mark(h, "M5.252 12.7 10.2 18.63 18.748 5.37"),
        ),
      ),
  });
};
