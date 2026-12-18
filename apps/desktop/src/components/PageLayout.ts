import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export type PageWidth = "full" | "wide" | "narrow";

export const PageLayout = <M>(h: Html.H<M>, options: { readonly width?: PageWidth } = {}) =>
  slot(
    h.div,
    "page-layout-content",
    "flex w-full flex-col gap-4",
    options.width === "wide" && "mx-auto max-w-5xl",
    options.width === "narrow" && "mx-auto max-w-3xl",
  ).forward((content) => slot(h.div, "page-layout", "p-4").children(content));

export const PageToolbar = <M>(h: Html.H<M>) =>
  slot(h.div, "page-toolbar", "-my-4 flex h-16 min-w-0 shrink-0 items-center justify-end gap-2");

export const PageContent = <M>(h: Html.H<M>) => slot(h.div, "page-content", "flex flex-col gap-4");

export const PageHeader = <M>(h: Html.H<M>) =>
  slot(
    h.header,
    "page-header",
    "grid auto-rows-min items-center gap-x-4 gap-y-1 empty:hidden has-data-[slot=page-action]:grid-cols-[minmax(0,1fr)_auto] has-data-[slot=page-description]:*:data-[slot=page-action]:row-end-3",
  );

export const PageHeading = <M>(h: Html.H<M>) =>
  slot(h.h1, "page-heading", "line-clamp-2 text-lg leading-tight font-medium wrap-anywhere");

export const PageDescription = <M>(h: Html.H<M>) =>
  slot(h.p, "page-description", "text-sm text-muted-foreground tabular-nums");

export const PageAction = <M>(h: Html.H<M>) =>
  slot(h.div, "page-action", "col-start-2 row-start-1 flex items-center gap-2 justify-self-end");
