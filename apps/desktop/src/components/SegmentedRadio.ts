import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { RadioGroup as KitRadioGroup } from "effect/ui/kit";

import { slot } from "@/ui/Slot";

const itemClass =
  "touch-target focus-ring relative inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-sm px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors select-none hover:text-foreground disabled:pointer-events-none disabled:opacity-64 data-checked:bg-background data-checked:text-foreground dark:data-checked:bg-accent";

export interface SegmentedOption<Value extends string, C> {
  readonly value: Value;
  readonly label: C;
}

export const SegmentedRadio = <M, Value extends string, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly label: string;
    readonly options: ReadonlyArray<SegmentedOption<Value, C>>;
    readonly value: Value;
    readonly onPick: (value: Value) => M;
  },
) =>
  KitRadioGroup(h, {
    key: options.key,
    onEmit: {
      Picked: ({ value }) => {
        const picked = options.options.find((option) => option.value === value);
        return picked === undefined ? undefined : options.onPick(picked.value);
      },
    },
    props: {
      items: options.options.map((option) => ({ value: option.value })),
      value: options.value,
    },
    view: (group) =>
      h.div.class("flex h-8 w-fit items-center rounded-md bg-muted p-0.5").children(
        group
          .root(h.div.attr("aria-label", options.label))
          .class("contents")
          .children(
            options.options.map((option) =>
              slot(
                group.radio({ element: h.button, value: option.value }),
                "segmented-radio",
                itemClass,
              )
                .key(option.value)
                .children(option.label),
            ),
          ),
      ),
  });
