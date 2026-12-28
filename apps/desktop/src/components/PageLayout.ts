import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

type PageWidth = "full" | "wide" | "narrow";

/** Narrower pages stay left-aligned, so the title never moves between pages. */
export const PageLayout = <M>(h: Html.H<M>, options: { readonly width?: PageWidth } = {}) =>
  slot(
    h.div,
    "page-layout-content",
    "flex w-full flex-col gap-4",
    options.width === "wide" && "max-w-5xl",
    options.width === "narrow" && "max-w-3xl",
  ).forward((content) =>
    slot(h.div, "page-layout", "p-4 has-[[data-slot=page-header]]:pt-0").children(content),
  );

/**
 * Page title, optional second line, then what you can do here on the right. It
 * is the top of the window: it stays put while the page scrolls, moves the
 * window, and leaves room for the window buttons.
 */
export const PageHeader = <M>(h: Html.H<M>) =>
  slot(
    h.header,
    "page-header",
    "window-drag sticky top-0 z-10 -mb-2 flex min-h-12 min-w-0 items-center gap-2 bg-background py-2 ps-(--window-start) pe-(--window-end)",
  );

export const PageHeading = <M>(h: Html.H<M>) =>
  slot(h.h1, "page-heading", "line-clamp-2 min-w-0 text-lg font-medium wrap-anywhere");

export const PageDescription = <M>(h: Html.H<M>) =>
  slot(h.p, "page-description", "truncate text-sm text-muted-foreground tabular-nums");

export const PageAction = <M>(h: Html.H<M>) =>
  slot(h.div, "page-action", "ms-auto flex shrink-0 items-center gap-2");
