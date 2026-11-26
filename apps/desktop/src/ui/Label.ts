import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

const label =
  "inline-flex items-center gap-2 text-base/4.5 font-medium text-foreground sm:text-sm/4";

export function Label<M>(
  h: Html.H<M>,
  options?: undefined,
): Html.Element<M, never, Html.EventsOf<"label">, HTMLLabelElement, "label">;
export function Label<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function Label<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element?: Html.Element<M, R, E, N, Tag> | undefined } = {},
) {
  return options.element === undefined
    ? slot(h.label, "label", label)
    : slot(options.element, "label", label);
}
