import type { Html } from "effect/ui/html";
import { Switch as KitSwitch, type SwitchProps } from "effect/ui/kit";

import { slot } from "@/ui/Slot";

export interface SwitchOptions<M, R> {
  readonly props: SwitchProps;
  readonly onToggle?:
    | ((event: { readonly checked: boolean }) => NoInfer<M> | undefined)
    | undefined;
  readonly element?:
    | Html.Element<M, R, Html.EventsOf<"button">, HTMLButtonElement, "button">
    | undefined;
}

export const Switch = <M, R = never>(h: Html.H<M>, options: SwitchOptions<M, R>) =>
  KitSwitch(h, {
    props: options.props,
    onToggle: options.onToggle,
    view: (parts) =>
      slot(
        parts.root(options.element ?? h.button),
        "switch",
        "touch-target focus-ring relative inline-flex h-5 w-8 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors data-checked:bg-primary data-unchecked:bg-input data-disabled:cursor-not-allowed data-disabled:opacity-64",
      ).children(
        slot(
          parts.thumb(h.span),
          "switch-thumb",
          "pointer-events-none block size-4 rounded-full bg-white transition-[translate] data-checked:translate-x-3 dark:data-checked:bg-background",
        ),
      ),
  });
