import type { Component, View } from "@effect/ui";
import {
  RadioGroup as KitRadioGroup,
  type RadioGroupEvents,
  type RadioGroupProps,
} from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

type KitRadioGroupParts = Component.Headless.Parts<typeof KitRadioGroup>;

const styled = <M>(h: Html.H<M>, group: KitRadioGroupParts) => ({
  radio: (value: string) =>
    slot(
      group.radio({ element: h.button, value }),
      "radio",
      "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-input bg-background shadow-xs/5 transition-shadow outline-none not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-full not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive/36 focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48 sm:size-4 dark:not-data-checked:bg-input/32 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:aria-invalid:ring-destructive/24 data-disabled:cursor-not-allowed data-disabled:opacity-64 [[data-disabled],[data-checked],[aria-invalid]]:shadow-none",
    ).children(
      group.indicator({
        element: slot(
          h.span,
          "radio-indicator",
          "absolute -inset-px flex size-4.5 items-center justify-center rounded-full before:size-2 before:rounded-full before:bg-primary-foreground sm:size-4 sm:before:size-1.5 data-checked:bg-primary data-unchecked:hidden",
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
