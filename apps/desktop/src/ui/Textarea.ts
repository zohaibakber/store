import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { slot } from "@/ui/Slot";

export interface TextareaOptions {
  readonly size?: "sm" | "default" | "lg" | undefined;
  readonly unstyled?: boolean | undefined;
  readonly class?: ClassValue;
}

const control =
  "relative inline-flex w-full rounded-lg border border-input bg-background text-base text-foreground shadow-xs/5 ring-ring/24 transition-shadow not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:border-ring has-focus-visible:ring-[3px] has-disabled:opacity-64 has-aria-invalid:border-destructive/36 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none sm:text-sm dark:bg-input/32 dark:not-has-disabled:has-not-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:has-aria-invalid:ring-destructive/24";

const textarea = (size: NonNullable<TextareaOptions["size"]>) => [
  "field-sizing-content min-h-17.5 w-full rounded-[inherit] px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] outline-none max-sm:min-h-20.5",
  size === "sm" &&
    "min-h-16.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] max-sm:min-h-19.5",
  size === "lg" && "min-h-18.5 py-[calc(--spacing(2)-1px)] max-sm:min-h-21.5",
];

const framed = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  element: Html.VoidElement<M, R, E, N, Tag>,
  options: TextareaOptions,
) => {
  const { size = "default", unstyled = false } = options;
  return slot(element, "textarea", textarea(size)).forward((node) =>
    slot(
      h.span.attr("data-size", size),
      "textarea-control",
      !unstyled && control,
      options.class,
    ).children(node),
  );
};

export function Textarea<M>(
  h: Html.H<M>,
  options?: TextareaOptions,
): Html.VoidElement<M, never, Html.EventsOf<"textarea">, HTMLTextAreaElement, "textarea">;
export function Textarea<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: TextareaOptions & { readonly element: Html.VoidElement<M, R, E, N, Tag> },
): Html.VoidElement<M, R, E, N, Tag>;
export function Textarea<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: TextareaOptions & {
    readonly element?: Html.VoidElement<M, R, E, N, Tag> | undefined;
  } = {},
) {
  const { element, ...rest } = options;
  return element === undefined ? framed(h, h.textarea, rest) : framed(h, element, rest);
}
