import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

export const CardSurface = <M>(h: Html.H<M>) =>
  slot(h.section, "card", "flex min-w-0 flex-col overflow-clip rounded-lg border bg-card");

/**
 * The one container. A border, a title row, then the content. Everything in it
 * starts 16px from the edge. `flush` drops the body padding for a table, a
 * chart or a list that brings its own.
 */
export const Card = <M, const C extends View.Children<M>, const A extends View.Children<M> = never>(
  h: Html.H<M>,
  options: {
    readonly children: C;
    readonly title?: string | undefined;
    readonly description?: string | undefined;
    readonly action?: A | undefined;
    readonly flush?: boolean;
  },
) => {
  const { action, children, description, flush = false, title } = options;
  return CardSurface(h).children(
    title !== undefined &&
      h.header
        .class("flex min-h-12 shrink-0 items-center gap-3 border-b px-4 py-2")
        .children(
          h.h2.class("shrink-0 text-sm font-medium").children(title),
          description !== undefined &&
            h.p
              .class("min-w-0 truncate text-sm text-muted-foreground tabular-nums")
              .children(description),
          action !== undefined &&
            h.div.class("ms-auto flex shrink-0 items-center gap-2").children(action),
        ),
    flush ? children : h.div.class("p-4").children(children),
  );
};

/** Figures side by side in one card, split by single hairlines however they wrap. */
export const CardGrid = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly children: C; readonly columns: string },
) =>
  CardSurface(h).children(
    h.div
      .class("-ms-px -mt-px grid *:border-s *:border-t *:px-4 *:py-3", options.columns)
      .children(options.children),
  );
