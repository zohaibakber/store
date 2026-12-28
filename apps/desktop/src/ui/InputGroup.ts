import * as Effect from "effect/Effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Input, type InputOptions } from "@/ui/Input";
import { slot } from "@/ui/Slot";

const interactive =
  "button, a, input, select, textarea, [role='button'], [role='combobox'], [role='listbox'], [data-slot='select-trigger']";

const FocusInputGroupControl = Mount.make(
  "FocusInputGroupControl",
  { args: {} },
  (node: HTMLElement) =>
    Effect.scoped(
      Effect.gen(function* () {
        const press = (event: MouseEvent) => {
          if (!(event.target instanceof Element) || event.target.closest(interactive) !== null) {
            return;
          }
          event.preventDefault();
          const parent = node.parentElement;
          const control = parent?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
            "input, textarea",
          );
          if (
            control !== undefined &&
            control !== null &&
            !parent?.querySelector("input:focus, textarea:focus")
          ) {
            control.focus();
          }
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => node.addEventListener("mousedown", press)),
          () => Effect.sync(() => node.removeEventListener("mousedown", press)),
        );
        return yield* Effect.never;
      }),
    ),
);

export const InputGroup = <M>(h: Html.H<M>) =>
  slot(
    h.div.attr("role", "group"),
    "input-group",
    "field inline-flex h-8 w-full min-w-0 items-center has-data-[align=end]:[&_input]:pe-2 has-[>[data-align=start]]:[&_input]:ps-2 *:data-[slot=input-control]:contents",
  );

export const InputGroupAddon = <M>(h: Html.H<M>, align: "start" | "end") =>
  slot(
    h.div.attr("data-align", align).onMount(FocusInputGroupControl()),
    "input-group-addon",
    "flex cursor-text items-center gap-2 whitespace-nowrap text-muted-foreground select-none",
    align === "start" ? "order-first ps-3" : "order-last pe-3 has-[>button]:pe-1 has-[>kbd]:pe-2",
  );

export const InputGroupInput = <M>(h: Html.H<M>, options: Omit<InputOptions<M>, "unstyled">) =>
  Input(h, { ...options, unstyled: true });
