import type { Component, View } from "@effect/ui";
import { ScrollArea as KitScrollArea, type ScrollAreaProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export interface ScrollAreaOptions<M, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props?: ScrollAreaProps | undefined;
  readonly children: C;
  readonly scrollFade?: boolean | undefined;
  readonly scrollbarGutter?: boolean | undefined;
  readonly fill?: boolean | undefined;
  readonly clampContentMinWidth?: boolean | undefined;
  readonly overscrollContain?: boolean | undefined;
}

export const ScrollArea = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: ScrollAreaOptions<M, C>,
) => {
  const {
    children,
    clampContentMinWidth = true,
    fill = false,
    overscrollContain = false,
    scrollFade = false,
    scrollbarGutter = false,
  } = options;
  const bar = (
    orientation: "vertical" | "horizontal",
    scrollArea: Component.Headless.Parts<typeof KitScrollArea>,
  ) =>
    scrollArea.scrollbar({
      element: slot(
        h.div,
        "scroll-area-scrollbar",
        "m-1 flex opacity-0 transition-opacity delay-300 data-hovering:opacity-100 data-hovering:delay-0 data-hovering:duration-100 data-scrolling:opacity-100 data-scrolling:delay-0 data-scrolling:duration-100 data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:flex-col data-[orientation=vertical]:w-1.5",
      ),
      thumb: slot(h.div, "scroll-area-thumb", "relative flex-1 rounded-full bg-foreground/20"),
      orientation,
    });
  return KitScrollArea(h, {
    key: options.key,
    props: options.props,
    view: (scrollArea) =>
      slot(scrollArea.root(h.div), "scroll-area", "size-full min-h-0").children(
        slot(
          scrollArea.viewport(h.div),
          "scroll-area-viewport",
          "h-full rounded-[inherit] transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          overscrollContain &&
            "data-has-overflow-x:overscroll-x-contain data-has-overflow-y:overscroll-y-contain",
          scrollFade &&
            "mask-t-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-start)))] mask-r-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-end)))] mask-b-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-end)))] mask-l-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-start)))] [--fade-size:1.5rem]",
          scrollbarGutter && "data-has-overflow-x:pb-2.5 data-has-overflow-y:pe-2.5",
        ).children(
          slot(scrollArea.content(h.div), "scroll-area-content", fill && "size-full")
            .style({ minWidth: clampContentMinWidth ? "0" : undefined })
            .children(children),
        ),
        bar("vertical", scrollArea),
        bar("horizontal", scrollArea),
        scrollArea.corner(slot(h.div, "scroll-area-corner")),
      ),
  });
};
