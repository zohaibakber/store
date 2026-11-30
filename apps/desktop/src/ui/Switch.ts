import { Switch as KitSwitch, type SwitchProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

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
        "inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px transition-[background-color,box-shadow] duration-200 outline-none [--thumb-size:--spacing(5)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background sm:[--thumb-size:--spacing(4)] data-checked:bg-primary data-unchecked:bg-input data-disabled:cursor-not-allowed data-disabled:opacity-64",
      ).children(
        slot(
          parts.thumb(h.span),
          "switch-thumb",
          "pointer-events-none block aspect-square h-full origin-left rounded-(--thumb-size) bg-background shadow-sm/5 will-change-transform [transition:translate_.15s,border-radius_.15s,scale_.1s_.1s,transform-origin_.15s] in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:rounded-[var(--thumb-size)/calc(var(--thumb-size)*1.1)] in-[[role=switch]:active,[data-slot=label]:active,[data-slot=field-label]:active]:not-data-disabled:scale-x-110 data-checked:origin-[var(--thumb-size)_50%] data-checked:translate-x-[calc(var(--thumb-size)-4px)]",
        ),
      ),
  });
