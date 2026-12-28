import { MinusSignIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import {
  NumberField as KitNumberField,
  type InputElement,
  type NumberFieldEvents,
  type NumberFieldProps,
} from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { slot } from "@/ui/Slot";

export type NumberFieldSize = "sm" | "default";

type KitNumberFieldParts = Component.Headless.Parts<typeof KitNumberField>;

const step =
  "touch-target relative flex shrink-0 cursor-pointer items-center justify-center px-2 hover:bg-accent";

const styled = <M>(
  h: Html.H<M>,
  numberField: KitNumberFieldParts,
  input: InputElement<M, never> | undefined,
) => ({
  group: slot(
    numberField.group(h.div),
    "number-field-group",
    "field flex h-8 w-full justify-between in-data-[size=sm]:h-7",
  ),
  decrement: slot(
    numberField.decrement({ element: h.button }),
    "number-field-decrement",
    step,
    "rounded-s-[inherit]",
  ).children(Icon(h, MinusSignIcon)),
  increment: slot(
    numberField.increment({ element: h.button }),
    "number-field-increment",
    step,
    "rounded-e-[inherit]",
  ).children(Icon(h, PlusSignIcon)),
  input: slot(
    numberField.input(input ?? h.input),
    "number-field-input",
    "h-full w-full min-w-0 grow bg-transparent px-3 tabular-nums outline-none [transition:background-color_5000000s_ease-in-out_0s] in-data-[size=sm]:px-2",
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
