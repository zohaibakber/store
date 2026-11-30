import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { EyeClosedIcon, EyeIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { Brand } from "@/components/Loading";
import { WindowDragStrip } from "@/shell/WindowControls";
import { Button } from "@/ui/Button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";

export const SERVER_UNREACHABLE = "Could not reach Tabaaq. Check your connection and try again.";

export const AuthScreen = <M>(h: Html.H<M>, options: { readonly standalone: boolean }) =>
  h.div
    .class("relative z-10 w-full max-w-sm")
    .forward((content) =>
      options.standalone
        ? h.main
            .class(
              "relative flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10",
            )
            .children(WindowDragStrip(h), content)
        : h.main
            .class("flex min-h-[70svh] flex-col items-center justify-center gap-6 p-6")
            .children(content),
    );

export const AuthHeader = <M, R, const D extends View.Children<M, R> = never>(
  h: Html.H<M>,
  options: { readonly title: string; readonly description?: D },
) =>
  h.div
    .class("flex flex-col items-center gap-2 text-center")
    .children(
      h.div
        .class("flex size-8 items-center justify-center rounded-md")
        .children(Brand(h, "size-8 rounded-md")),
      h.span.class("sr-only").children("Tabaaq"),
      h.h1.class("text-lg font-medium").children(options.title),
      options.description !== undefined &&
        h.p.class("text-xs text-muted-foreground").children(options.description),
    );

export const UseAnotherEmail = <M>(
  h: Html.H<M>,
  options: { readonly onClick: M; readonly disabled: boolean },
) =>
  h.button
    .attr("type", "button")
    .disabled(options.disabled)
    .class("underline underline-offset-4 hover:text-foreground")
    .on("click", options.onClick)
    .children("Use another email");

export const PasswordInput = <M>(
  h: Html.H<M>,
  options: {
    readonly id: string;
    readonly autocomplete: string;
    readonly value: string;
    readonly visible: boolean;
    readonly invalid: boolean;
    readonly disabled: boolean;
    readonly onUpdate: (value: string) => NoInfer<M>;
    readonly onToggle: NoInfer<M>;
  },
) =>
  InputGroup(h).children(
    InputGroupInput(h, {
      props: { value: options.value, disabled: options.disabled },
      onUpdate: ({ value }) => options.onUpdate(value),
      element: h.input.attrs({
        id: options.id,
        autocomplete: options.autocomplete,
        "aria-invalid": options.invalid ? "true" : undefined,
        type: options.visible ? "text" : "password",
      }),
    }),
    InputGroupAddon(h, { align: "inline-end" }).children(
      Button(h, { size: "icon-xs", variant: "ghost" })
        .attrs({
          "aria-label": options.visible ? "Hide password" : "Show password",
          "aria-pressed": options.visible ? "true" : "false",
        })
        .on("click", options.onToggle)
        .children(Icon(h, options.visible ? EyeClosedIcon : EyeIcon).attr("aria-hidden", "true")),
    ),
  );
