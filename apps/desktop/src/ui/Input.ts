import { Input as KitInput, type InputElement, type InputProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { slot } from "@/ui/Slot";

export interface InputOptions<M> {
  readonly props: InputProps;
  readonly onUpdate?: ((event: { readonly value: string }) => NoInfer<M> | undefined) | undefined;
  readonly element?: InputElement<M, never> | undefined;
  readonly size?: "sm" | "default" | "lg" | undefined;
  readonly unstyled?: boolean | undefined;
  readonly class?: ClassValue;
}

const control =
  "relative inline-flex w-full rounded-lg border border-input bg-background text-base text-foreground shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-autofill:bg-foreground/4 has-focus-visible:border-ring has-focus-visible:ring-[3px] has-disabled:opacity-64 has-aria-invalid:border-destructive/36 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none sm:text-sm dark:bg-input/32 dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24";

const input = (size: NonNullable<InputOptions<never>["size"]>) => [
  "h-8.5 w-full min-w-0 rounded-[inherit] px-[calc(--spacing(3)-1px)] leading-8.5 outline-none [transition:background-color_5000000s_ease-in-out_0s] placeholder:text-muted-foreground/72 sm:h-7.5 sm:leading-7.5",
  size === "sm" && "h-7.5 px-[calc(--spacing(2.5)-1px)] leading-7.5 sm:h-6.5 sm:leading-6.5",
  size === "lg" && "h-9.5 leading-9.5 sm:h-8.5 sm:leading-8.5",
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
      !unstyled && control,
      options.class,
    ).children(node),
  );
};
