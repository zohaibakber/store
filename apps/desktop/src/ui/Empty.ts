import type { Html } from "@effect/ui/html";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { slot } from "@/ui/Slot";

const emptyMediaVariants = cva(
  "flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "relative flex size-9 shrink-0 items-center justify-center rounded-md border bg-card text-foreground shadow-sm/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)] [&_svg:not([class*='size-'])]:size-4.5",
      },
    },
  },
);

export const Empty = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty",
    "flex min-w-0 flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center text-balance md:py-20",
  );

export const EmptyHeader = <M>(h: Html.H<M>) =>
  slot(h.div, "empty-header", "flex max-w-sm flex-col items-center text-center");

export const EmptyMedia = <M>(
  h: Html.H<M>,
  options: VariantProps<typeof emptyMediaVariants> = {},
) => {
  const variant = options.variant ?? "default";
  const card = emptyMediaVariants({ variant });
  return slot(h.div, "empty-media-content", card).forward((content) =>
    slot(h.div.attr("data-variant", variant), "empty-media", "relative mb-6").children(
      variant === "icon" && [
        h.div
          .attr("aria-hidden", "true")
          .class(
            cn(
              card,
              "pointer-events-none absolute bottom-px origin-bottom-left -translate-x-0.5 scale-84 -rotate-10 shadow-none",
            ),
          ),
        h.div
          .attr("aria-hidden", "true")
          .class(
            cn(
              card,
              "pointer-events-none absolute bottom-px origin-bottom-right translate-x-0.5 scale-84 rotate-10 shadow-none",
            ),
          ),
      ],
      content,
    ),
  );
};

export const EmptyTitle = <M>(h: Html.H<M>) =>
  slot(h.div, "empty-title", "font-heading text-lg font-medium");

export const EmptyDescription = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty-description",
    "text-sm text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary [[data-slot=empty-title]+&]:mt-1",
  );

export const EmptyContent = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty-content",
    "flex w-full max-w-sm min-w-0 flex-col items-center gap-4 text-sm text-balance",
  );
