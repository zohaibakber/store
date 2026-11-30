import type { Component, View } from "@effect/ui";
import {
  NumberField as KitNumberField,
  type InputElement,
  type NumberFieldEvents,
  type NumberFieldProps,
} from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { MinusSignIcon, PlusSignIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { slot } from "@/ui/Slot";

export type NumberFieldSize = "sm" | "default" | "lg";

type KitNumberFieldParts = Component.Headless.Parts<typeof KitNumberField>;

const step =
  "relative flex shrink-0 cursor-pointer items-center justify-center px-[calc(--spacing(3)-1px)] transition-colors hover:bg-accent in-data-[size=sm]:px-[calc(--spacing(2.5)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11";

const styled = <M>(
  h: Html.H<M>,
  numberField: KitNumberFieldParts,
  input: InputElement<M, never> | undefined,
) => ({
  group: slot(
    numberField.group(h.div),
    "number-field-group",
    "relative flex w-full justify-between rounded-lg border border-input bg-background text-base text-foreground shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-data-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] focus-within:border-ring focus-within:ring-[3px] has-autofill:bg-foreground/4 has-aria-invalid:border-destructive/36 focus-within:has-aria-invalid:border-destructive/64 focus-within:has-aria-invalid:ring-destructive/16 sm:text-sm dark:bg-input/32 dark:not-data-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24 data-disabled:pointer-events-none data-disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [[data-disabled],:focus-within,[aria-invalid]]:shadow-none",
  ),
  decrement: slot(
    numberField.decrement({ element: h.button }),
    "number-field-decrement",
    step,
    "rounded-s-[calc(var(--radius-lg)-1px)]",
  ).children(Icon(h, MinusSignIcon)),
  increment: slot(
    numberField.increment({ element: h.button }),
    "number-field-increment",
    step,
    "rounded-e-[calc(var(--radius-lg)-1px)]",
  ).children(Icon(h, PlusSignIcon)),
  input: slot(
    numberField.input(input ?? h.input),
    "number-field-input",
    "h-8.5 w-full min-w-0 grow bg-transparent px-[calc(--spacing(3)-1px)] text-center leading-8.5 tabular-nums outline-none [transition:background-color_5000000s_ease-in-out_0s] in-data-[size=lg]:h-9.5 in-data-[size=lg]:leading-9.5 in-data-[size=sm]:h-7.5 in-data-[size=sm]:px-[calc(--spacing(2.5)-1px)] in-data-[size=sm]:leading-7.5 sm:h-7.5 sm:leading-7.5 sm:in-data-[size=lg]:h-8.5 sm:in-data-[size=lg]:leading-8.5 sm:in-data-[size=sm]:h-6.5 sm:in-data-[size=sm]:leading-8.5",
  ),
});

export type NumberFieldParts<M> = ReturnType<typeof styled<M>>;

export interface NumberFieldOptions<M, C extends View.Children<M>> extends View.Child.Options<
  NumberFieldProps,
  NumberFieldEvents,
  M
> {
  readonly size?: NumberFieldSize | undefined;
  readonly input?: InputElement<M, never> | undefined;
  readonly view?: ((numberField: NumberFieldParts<M>) => C) | undefined;
}

export const NumberField = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: NumberFieldOptions<M, C>,
) => {
  const { input, size = "default", view, ...child } = options;
  return KitNumberField(h, {
    ...child,
    view: (numberField) => {
      const parts = styled(h, numberField, input);
      return slot(
        numberField.root(h.div.attr("data-size", size)),
        "number-field",
        "flex w-full flex-col items-start gap-2",
      ).children(
        view?.(parts) ?? parts.group.children(parts.decrement, parts.input, parts.increment),
      );
    },
  });
};
