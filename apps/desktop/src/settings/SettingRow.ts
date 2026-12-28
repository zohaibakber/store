import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** One setting per row, split by full-width lines. Goes in a flush `Card`. */
export const SettingRows = <M, const C extends View.Children<M>>(h: Html.H<M>, children: C) =>
  h.div.class("flex flex-col divide-y").children(children);

/** What the setting is on the left, the control that changes it on the right. */
export const SettingRow = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly labelFor?: string;
    readonly description?: string | undefined;
    readonly failed?: boolean;
    readonly control: C;
  },
) =>
  h.div
    .class("flex items-center justify-between gap-4 px-4 py-3 text-sm")
    .children(
      h.div
        .class("min-w-0")
        .children(
          options.labelFor === undefined
            ? h.p.class("font-medium").children(options.title)
            : h.label
                .attr("for", options.labelFor)
                .class("block font-medium")
                .children(options.title),
          options.description !== undefined &&
            h.p
              .class(
                "text-xs text-pretty",
                options.failed === true ? "text-destructive-foreground" : "text-muted-foreground",
              )
              .children(options.description),
        ),
      h.div.class("flex shrink-0 items-center gap-2").children(options.control),
    );
