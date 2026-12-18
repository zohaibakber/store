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

const input = (size: InputShellSize) => [
  inputFieldClass(size),
  "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none",
  "[&[type=file]]:text-muted-foreground file:me-3 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
];

export const Input = <M>(h: Html.H<M>, options: InputOptions<M>) => {
  const { size = "default", unstyled = false } = options;
  return slot(
    KitInput(h, { element: options.element, onUpdate: options.onUpdate, props: options.props }),
    "input",
    input(size),
  ).forward((node) =>
    slot(
      h.span.attr("data-size", size),
      "input-control",
      !unstyled && inputControlClass,
      options.class,
    ).children(node),
  );
};
