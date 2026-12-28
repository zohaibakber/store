import type { ClassValue } from "clsx";
import type { Html } from "effect/ui/html";
import { Input as KitInput, type InputElement, type InputProps } from "effect/ui/kit";

import { inputControlClass, inputFieldClass, type InputShellSize } from "@/ui/InputShell";
import { slot } from "@/ui/Slot";

export interface InputOptions<M> {
  readonly props: InputProps;
  readonly onUpdate?: ((event: { readonly value: string }) => NoInfer<M> | undefined) | undefined;
  readonly element?: InputElement<M, never> | undefined;
  readonly size?: InputShellSize | undefined;
  readonly unstyled?: boolean | undefined;
  readonly class?: ClassValue;
}

const input = [
  inputFieldClass,
  "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none",
];

export const Input = <M>(h: Html.H<M>, options: InputOptions<M>) => {
  const { size = "default", unstyled = false } = options;
  return slot(
    KitInput(h, { element: options.element, onUpdate: options.onUpdate, props: options.props }),
    "input",
    input,
  ).forward((node) =>
    slot(
      h.span.attr("data-size", size),
      "input-control",
      !unstyled && inputControlClass(size),
      options.class,
    ).children(node),
  );
};
