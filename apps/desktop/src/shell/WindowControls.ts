import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Cancel01Icon, Copy01Icon, MinusSignIcon, SquareIcon } from "@hugeicons/core-free-icons";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Icon } from "@/components/Icon";
import { ShellClient } from "@/platform/ShellClient";
import { Button } from "@/ui/Button";

const WindowControlsMessage = UiSchema.TaggedEnum({
  ChangedMaximized: { maximized: Schema.Boolean },
  ClickedMinimise: {},
  ClickedMaximise: {},
  ClickedClose: {},
});

class MinimiseWindow extends Command.Service<MinimiseWindow>()("window/MinimiseWindow", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.WindowMinimize())),
  );
}

class ToggleMaximiseWindow extends Command.Service<ToggleMaximiseWindow>()(
  "window/ToggleMaximiseWindow",
  { args: {}, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.WindowToggleMaximize())),
  );
}

class CloseWindow extends Command.Service<CloseWindow>()("window/CloseWindow", {
  args: {},
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.WindowClose())),
  );
}

const windowMaximized = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.WindowMaximized().pipe(Stream.orDie)),
);

export const WindowControlsNoDeps = Html.component({
  name: "WindowControls",
  model: Schema.Struct({ maximized: Schema.Boolean }),
  message: WindowControlsMessage,
}).make({
  init: () => ({ maximized: false }),
  update: {
    ChangedMaximized: ($, { maximized }) => $.evolve({ maximized }),
    ClickedMinimise: ($) => $.run(MinimiseWindow.make().pipe(Command.asNoop)),
    ClickedMaximise: ($) => $.run(ToggleMaximiseWindow.make().pipe(Command.asNoop)),
    ClickedClose: ($) => $.run(CloseWindow.make().pipe(Command.asNoop)),
  },
  subscriptions: () => [
    Subscription.make(
      "maximized",
      windowMaximized.pipe(
        Stream.map((maximized) => WindowControlsMessage.ChangedMaximized({ maximized })),
      ),
    ),
  ],
  view: (h, model) =>
    h.div
      .attr("data-slot", "window-controls")
      .class("flex items-center gap-1 [-webkit-app-region:no-drag]")
      .children(
        Button(h, { size: "icon-sm", variant: "ghost" })
          .attr("aria-label", "Minimise")
          .on("click", WindowControlsMessage.ClickedMinimise())
          .children(Icon(h, MinusSignIcon).attr("aria-hidden", "true")),
        Button(h, { size: "icon-sm", variant: "ghost" })
          .attr("aria-label", model.maximized ? "Restore" : "Maximise")
          .on("click", WindowControlsMessage.ClickedMaximise())
          .children(
            Icon(h, model.maximized ? Copy01Icon : SquareIcon, { class: "size-3.5" }).attr(
              "aria-hidden",
              "true",
            ),
          ),
        Button(h, { size: "icon-sm", variant: "ghost" })
          .attr("aria-label", "Close")
          .on("click", WindowControlsMessage.ClickedClose())
          .children(Icon(h, Cancel01Icon).attr("aria-hidden", "true")),
      ),
});

export const WindowControls = WindowControlsNoDeps.pipe(
  Component.provide([MinimiseWindow.layer, ToggleMaximiseWindow.layer, CloseWindow.layer]),
);

export const WindowDragStrip = <M>(h: Html.H<M>, className?: string) =>
  h.div
    .attr("data-slot", "window-drag-strip")
    .class(
      "absolute inset-x-0 top-0 z-0 flex h-10 items-center justify-end pe-2 [-webkit-app-region:drag]",
      className,
    )
    .children(WindowControls(h, { key: "window-controls" }));
