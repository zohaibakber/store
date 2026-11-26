import type { View } from "@effect/ui";
import { RadioGroup as KitRadioGroup } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

const itemClass =
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent text-base font-medium whitespace-nowrap text-muted-foreground/72 outline-2 outline-transparent transition-colors select-none hover:bg-transparent hover:text-muted-foreground focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-64 sm:text-sm data-disabled:pointer-events-none data-disabled:opacity-64 gap-1.5 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0 h-7.5 px-2 sm:h-6.5 data-checked:bg-background data-checked:text-foreground data-checked:shadow-sm/5 dark:data-checked:bg-input";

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
      h.div
        .class(
          "relative z-0 flex w-fit items-center justify-center gap-0.5 rounded-lg bg-muted p-0.5",
        )
        .children(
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
