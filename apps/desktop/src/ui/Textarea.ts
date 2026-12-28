import type { ClassValue } from "clsx";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export interface TextareaOptions {
  readonly class?: ClassValue;
}

const framed = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  element: Html.VoidElement<M, R, E, N, Tag>,
  options: TextareaOptions,
) =>
  slot(
    element,
    "textarea",
    "field-sizing-content min-h-16 w-full rounded-[inherit] px-3 py-1 outline-none placeholder:text-muted-foreground",
  ).forward((node) =>
    slot(h.span, "textarea-control", "field inline-flex w-full", options.class).children(node),
  );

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
