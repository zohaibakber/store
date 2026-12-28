import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import {
  RadioGroup as KitRadioGroup,
  type RadioGroupEvents,
  type RadioGroupProps,
} from "effect/ui/kit";

import { slot } from "@/ui/Slot";

type KitRadioGroupParts = Component.Headless.Parts<typeof KitRadioGroup>;

const styled = <M>(h: Html.H<M>, group: KitRadioGroupParts) => ({
  radio: (value: string) =>
    slot(
      group.radio({ element: h.button, value }),
      "radio",
      "touch-target focus-ring relative inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background aria-invalid:border-destructive data-disabled:cursor-not-allowed data-disabled:opacity-64",
    ).children(
      group.indicator({
        element: slot(
          h.span,
          "radio-indicator",
          "absolute -inset-px flex items-center justify-center rounded-full before:rounded-full before:bg-primary-foreground data-checked:bg-primary data-unchecked:hidden size-4 before:size-1.5",
        ),
        value,
      }),
    ),
});

export type RadioGroupParts<M> = ReturnType<typeof styled<M>>;

export interface RadioGroupOptions<M, R, C extends View.Children<M>> extends View.Child.Options<
  RadioGroupProps,
  RadioGroupEvents,
  M
> {
  readonly element?: Html.Element<M, R, Html.EventsOf<"div">, HTMLDivElement, "div"> | undefined;
  readonly view: (group: RadioGroupParts<M>) => C;
}

export const RadioGroup = <M, R = never, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: RadioGroupOptions<M, R, C>,
) => {
  const { element, view, ...child } = options;
  return KitRadioGroup(h, {
    ...child,
    view: (group) =>
      slot(group.root(element ?? h.div), "radio-group", "flex flex-col gap-3").children(
        view(styled(h, group)),
      ),
  });
};
