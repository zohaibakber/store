import type { ClassValue } from "clsx";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export type InputShellSize = "sm" | "default";

export const inputControlClass = (size: InputShellSize) => [
  "field inline-flex w-full",
  size === "sm" ? "h-7" : "h-8",
];

export const inputFieldClass =
  "h-full w-full min-w-0 rounded-[inherit] px-3 outline-none [transition:background-color_5000000s_ease-in-out_0s] in-data-[size=sm]:px-2";

export const InputShell = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  input: Html.VoidElement<M, R, E, N, Tag>,
  options: { readonly name: string; readonly size?: InputShellSize; readonly class?: ClassValue },
) => {
  const size = options.size ?? "default";
  return slot(input, options.name, inputFieldClass).forward((node) =>
    slot(
      h.span.attr("data-size", size),
      "input-control",
      inputControlClass(size),
      options.class,
    ).children(node),
  );
};
