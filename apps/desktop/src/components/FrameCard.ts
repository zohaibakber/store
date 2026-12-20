import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/ui/Frame";

export const FrameCard = <
  M,
  const C extends View.Children<M>,
  const A extends View.Children<M> = never,
>(
  h: Html.H<M>,
  options: {
    readonly children: C;
    readonly title?: string | undefined;
    readonly description?: string | undefined;
    readonly action?: A | undefined;
    readonly flush?: boolean;
    readonly table?: boolean;
  },
) => {
  const { action, children, description, flush = false, table = false, title } = options;
  const hasHeader = title !== undefined || description !== undefined || action !== undefined;
  const body = table
    ? FramePanel(h)
        .class("flex-1 overflow-hidden")
        .children(
          h.div
            .class(
              "-m-5 [&_[data-slot=table-cell]]:first:ps-5 [&_[data-slot=table-cell]]:last:pe-5 [&_[data-slot=table-head]]:h-8 [&_[data-slot=table-head]]:text-xs [&_[data-slot=table-head]]:first:ps-5 [&_[data-slot=table-head]]:last:pe-5",
            )
            .children(children),
        )
    : flush
      ? FramePanel(h)
          .class("flex-1 overflow-hidden")
          .children(h.div.class("-m-5").children(children))
      : FramePanel(h).class("flex-1").children(children);
  return Frame(h).children(
    hasHeader &&
      FrameHeader(h)
        .class("min-w-0 flex-row items-center")
        .children(
          title !== undefined && FrameTitle(h).class("shrink-0").children(title),
          description !== undefined &&
            FrameDescription(h)
              .class("ms-3 min-w-0")
              .children(h.span.class("block truncate tabular-nums").children(description)),
          action !== undefined &&
            h.div.class("-my-2 ms-auto flex shrink-0 items-center ps-3").children(action),
        ),
    body,
  );
};
