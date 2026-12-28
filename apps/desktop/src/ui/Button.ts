import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";
import { Spinner } from "@/ui/Spinner";

const buttonVariants = cva(
  "touch-target relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm font-medium whitespace-nowrap focus-ring transition-colors disabled:pointer-events-none disabled:not-data-loading:text-muted-foreground data-loading:text-transparent data-loading:select-none data-loading:[&_img]:hidden disabled:not-data-loading:[&_kbd]:opacity-0 disabled:not-data-loading:[&_svg]:opacity-64 data-loading:[&_svg:not([data-slot=button-loading-indicator])]:hidden",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-8 px-3",
        icon: "size-8",
        "icon-sm": "size-7 in-data-[slot=input-group]:size-6",
        lg: "h-10 px-4",
        sm: "h-7 px-2",
      },
      variant: {
        default:
          "border-primary bg-primary text-primary-foreground hover:bg-primary/88 disabled:not-data-loading:border-border disabled:not-data-loading:bg-muted data-pressed:bg-primary/88",
        destructive:
          "border-destructive bg-destructive text-white hover:bg-destructive/88 disabled:not-data-loading:border-border disabled:not-data-loading:bg-muted data-pressed:bg-destructive/88",
        ghost: "border-transparent text-foreground hover:bg-accent data-pressed:bg-accent",
        outline:
          "border-input bg-background text-foreground hover:bg-accent data-pressed:bg-accent",
      },
    },
  },
);

export interface ButtonOptions extends VariantProps<typeof buttonVariants> {
  readonly loading?: boolean | undefined;
}

const withLoading = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  button: Html.Element<M, R, E, N, Tag>,
  loading: boolean,
  filled: boolean,
) =>
  loading
    ? button
        .attrs({ "aria-disabled": "true", "data-loading": "" })
        .disabled(true)
        .forward((node) =>
          node.children(
            slot(
              Spinner(h),
              "button-loading-indicator",
              !filled
                ? "pointer-events-none absolute text-foreground"
                : "pointer-events-none absolute text-primary-foreground",
            ),
          ),
        )
    : button;

export function Button<M>(
  h: Html.H<M>,
  options?: ButtonOptions,
): Html.Element<M, never, Html.EventsOf<"button">, HTMLButtonElement, "button">;
export function Button<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: ButtonOptions & { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function Button<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: ButtonOptions & { readonly element?: Html.Element<M, R, E, N, Tag> | undefined } = {},
) {
  const { element, loading = false, ...variants } = options;
  const base = buttonVariants(variants);
  const filled = variants.variant !== "outline" && variants.variant !== "ghost";
  return element === undefined
    ? withLoading(h, slot(h.button.attr("type", "button"), "button", base), loading, filled)
    : withLoading(h, slot(element, "button", base), loading, filled);
}
