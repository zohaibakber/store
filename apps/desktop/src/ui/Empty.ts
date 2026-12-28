import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export const Empty = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty",
    "flex min-w-0 flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center text-balance",
  );

export const EmptyHeader = <M>(h: Html.H<M>) =>
  slot(h.div, "empty-header", "flex max-w-sm flex-col items-center gap-1");

export const EmptyMedia = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty-media",
    "mb-3 flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-5",
  );

export const EmptyTitle = <M>(h: Html.H<M>) => slot(h.div, "empty-title", "text-base font-medium");

export const EmptyDescription = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "empty-description",
    "text-sm text-muted-foreground [&>a]:underline [&>a]:underline-offset-4",
  );

export const EmptyContent = <M>(h: Html.H<M>) =>
  slot(h.div, "empty-content", "flex w-full max-w-sm min-w-0 flex-col items-center gap-3 text-sm");
