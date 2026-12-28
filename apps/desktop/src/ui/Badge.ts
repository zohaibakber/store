import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

const badgeVariants = cva(
  "inline-flex h-5 min-w-5 shrink-0 items-center justify-center gap-1 rounded-sm border border-transparent px-1 text-xs font-medium whitespace-nowrap",
  {
    defaultVariants: {
      variant: "neutral",
    },
    variants: {
      variant: {
        error: "bg-destructive/8 text-destructive-foreground dark:bg-destructive/16",
        info: "bg-info/8 text-info-foreground dark:bg-info/16",
        neutral: "border-border text-foreground",
        success: "bg-success/8 text-success-foreground dark:bg-success/16",
        warning: "bg-warning/8 text-warning-foreground dark:bg-warning/16",
      },
    },
  },
);

export interface BadgeOptions<M, R, E, N, Tag extends string> extends VariantProps<
  typeof badgeVariants
> {
  readonly element?: Html.Element<M, R, E, N, Tag> | undefined;
}

export function Badge<M>(
  h: Html.H<M>,
  options?: VariantProps<typeof badgeVariants>,
): Html.Element<M, never, Html.EventsOf<"span">, HTMLSpanElement, "span">;
export function Badge<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: BadgeOptions<M, R, E, N, Tag> & { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function Badge<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: BadgeOptions<M, R, E, N, Tag> = {},
) {
  const { element, ...variants } = options;
  const base = badgeVariants(variants);
  return element === undefined ? slot(h.span, "badge", base) : slot(element, "badge", base);
}
