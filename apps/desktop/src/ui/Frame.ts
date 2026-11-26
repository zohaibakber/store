import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export const Frame = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "frame",
    "relative flex flex-col rounded-2xl bg-muted/72 p-1",
    "*:[[data-slot=frame-panel]+[data-slot=frame-panel]]:mt-1",
  );

export const FramePanel = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "frame-panel",
    "relative rounded-xl border bg-background bg-clip-padding p-5 shadow-xs/5 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
  );

export const FrameHeader = <M>(h: Html.H<M>) =>
  slot(h.header, "frame-panel-header", "flex flex-col px-5 py-4");

export const FrameTitle = <M>(h: Html.H<M>) =>
  slot(h.div, "frame-panel-title", "text-sm font-medium");

export const FrameDescription = <M>(h: Html.H<M>) =>
  slot(h.div, "frame-panel-description", "text-sm text-muted-foreground");

export const FrameFooter = <M>(h: Html.H<M>) => slot(h.footer, "frame-panel-footer", "px-5 py-4");
