import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

const alertVariants = cva(
  "relative grid w-full items-start gap-x-3 gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] [&>svg]:h-lh [&>svg]:w-4",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-card [&>svg]:text-muted-foreground",
        error: "border-destructive/40 bg-destructive/4 [&>svg]:text-destructive",
        info: "border-info/40 bg-info/4 [&>svg]:text-info",
        warning: "border-warning/40 bg-warning/4 [&>svg]:text-warning",
      },
    },
  },
);

export const Alert = <M>(h: Html.H<M>, options: VariantProps<typeof alertVariants> = {}) =>
  slot(h.div.attr("role", "alert"), "alert", alertVariants(options));

export const AlertTitle = <M>(h: Html.H<M>) =>
  slot(h.div, "alert-title", "font-medium [svg~&]:col-start-2");

export const AlertDescription = <M>(h: Html.H<M>) =>
  slot(h.div, "alert-description", "flex flex-col gap-2 text-muted-foreground [svg~&]:col-start-2");

export const AlertAction = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "alert-action",
    "flex gap-1 row-start-1 row-end-3 self-center [[data-slot=alert-description]~&]:col-start-2 [[data-slot=alert-title]~&]:col-start-2 [svg~&]:col-start-2 [svg~[data-slot=alert-description]~&]:col-start-3 [svg~[data-slot=alert-title]~&]:col-start-3",
  );
