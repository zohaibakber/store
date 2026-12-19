import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import { UiSchema, type View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import { Html } from "effect/ui/html";
import { Tooltip as KitTooltip, TooltipProps } from "effect/ui/kit";

import { popupReset } from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { TooltipProvider } from "effect/ui/kit";

const TooltipMessage = UiSchema.TaggedEnum({
  RequestedOpenTooltip: {},
  RequestedCloseTooltip: {},
});

export const Tooltip = Html.component({
  name: "Tooltip",
  props: Schema.Struct(Struct.omit(TooltipProps.fields, ["open"])),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: TooltipMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenTooltip: ($) => $.evolve({ open: true }),
    RequestedCloseTooltip: ($) => $.evolve({ open: false }),
  },
  parts: (p, model) =>
    p.child(KitTooltip, {
      props: { side: "top", align: "center", sideOffset: 4, ...p.props, open: model.open },
      onEmit: {
        RequestedOpen: () => TooltipMessage.RequestedOpenTooltip(),
        RequestedClose: () => TooltipMessage.RequestedCloseTooltip(),
      },
      parts: (tooltip) => tooltip,
    }),
});

export type TooltipParts = Component.Headless.Parts<typeof Tooltip>;

export const TooltipPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  tooltip: TooltipParts,
  options: { readonly children: C },
) =>
  tooltip
    .positioner(
      slot(
        h.div,
        "tooltip-positioner",
        "z-50 max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none",
        popupReset,
      ),
    )
    .children(
      tooltip
        .popup(
          slot(
            h.div,
            "tooltip-popup",
            "relative flex w-fit origin-(--transform-origin) rounded-md border bg-popover px-2 py-1 text-xs text-balance text-popover-foreground shadow-md/5 transition-[scale,opacity] not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:scale-98 data-ending-style:opacity-0 data-instant:duration-0 data-starting-style:scale-98 data-starting-style:opacity-0 dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
          ),
        )
        .children(options.children),
    );
