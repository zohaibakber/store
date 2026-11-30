import type { Html } from "@effect/ui/html";
import { cva, type VariantProps } from "class-variance-authority";

import { slot } from "@/ui/Slot";

const alertVariants = cva(
  "relative grid w-full items-start gap-x-2 gap-y-0.5 rounded-xl border px-3.5 py-3 text-sm text-card-foreground has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-2 has-[>svg]:has-data-[slot=alert-action]:grid-cols-[calc(var(--spacing)*4)_1fr_auto] [&>svg]:h-lh [&>svg]:w-4",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-transparent dark:bg-input/32 [&>svg]:text-muted-foreground",
        error: "border-destructive/32 bg-destructive/4 [&>svg]:text-destructive",
        info: "border-info/32 bg-info/4 [&>svg]:text-info",
        success: "border-success/32 bg-success/4 [&>svg]:text-success",
        warning: "border-warning/32 bg-warning/4 [&>svg]:text-warning",
      },
    },
  },
);

export const Alert = <M>(h: Html.H<M>, options: VariantProps<typeof alertVariants> = {}) =>
  slot(h.div.attr("role", "alert"), "alert", alertVariants(options));

export const AlertTitle = <M>(h: Html.H<M>) =>
  slot(h.div, "alert-title", "font-medium [svg~&]:col-start-2");

export const AlertDescription = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "alert-description",
    "flex flex-col gap-2.5 text-muted-foreground [svg~&]:col-start-2",
  );

export const AlertAction = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "alert-action",
    "flex gap-1 max-sm:col-start-2 max-sm:mt-2 sm:row-start-1 sm:row-end-3 sm:self-center sm:[[data-slot=alert-description]~&]:col-start-2 sm:[[data-slot=alert-title]~&]:col-start-2 sm:[svg~&]:col-start-2 sm:[svg~[data-slot=alert-description]~&]:col-start-3 sm:[svg~[data-slot=alert-title]~&]:col-start-3",
  );
