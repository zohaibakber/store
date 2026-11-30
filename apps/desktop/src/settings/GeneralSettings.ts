import { UiSchema } from "@effect/ui";
import { RadioGroup as KitRadioGroup } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import { ReloadIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { THEME_OPTIONS, ThemePreference } from "@/domain/Theme";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { ThemeProvider, ThemeProviderMessage } from "@/shell/ThemeProvider";
import { Button } from "@/ui/Button";

const GeneralSettingsMessage = UiSchema.TaggedEnum({
  PickedTheme: { preference: ThemePreference },
  ClickedCheckForUpdates: {},
});

const decodeThemePreference = Schema.decodeUnknownOption(ThemePreference);

const thumbnail = <M>(h: Html.H<M>, preference: ThemePreference) =>
  h.svg
    .attrs({ "aria-hidden": "true", fill: "none", viewBox: "0 0 88 70" })
    .class("size-full")
    .children(
      preference === "system"
        ? [
            h.path.class("fill-(--color-neutral-100)").attr("d", "M0 0h44v70H0z"),
            h.path.class("fill-(--color-neutral-900)").attr("d", "M44 0h44v70H44z"),
            h.path.class("fill-white").attr("d", "M10 12a4 4 0 0 1 4-4h30v62H10V12Z"),
            h.path.class("fill-(--color-neutral-800)").attr("d", "M44 8h44v62H44V8Z"),
            h.circle.class("fill-(--color-neutral-300)").attrs({ cx: "28", cy: "26", r: "8" }),
            h.circle.class("fill-(--color-neutral-600)").attrs({ cx: "60", cy: "26", r: "8" }),
          ]
        : [
            h.path
              .class(
                preference === "dark" ? "fill-(--color-neutral-900)" : "fill-(--color-neutral-100)",
              )
              .attr("d", "M0 0h88v70H0z"),
            h.path
              .class(preference === "dark" ? "fill-(--color-neutral-800)" : "fill-white")
              .attr("d", "M10 12a4 4 0 0 1 4-4h74v62H10V12Z"),
            h.circle
              .class(
                preference === "dark" ? "fill-(--color-neutral-600)" : "fill-(--color-neutral-300)",
              )
              .attrs({ cx: "28", cy: "26", r: "8" }),
            h.rect
              .class(
                preference === "dark" ? "fill-(--color-neutral-700)" : "fill-(--color-neutral-200)",
              )
              .attrs({ height: "4", rx: "2", width: "58", x: "20", y: "42" }),
            h.rect
              .class(
                preference === "dark" ? "fill-(--color-neutral-700)" : "fill-(--color-neutral-200)",
              )
              .attrs({ height: "4", rx: "2", width: "42", x: "20", y: "52" }),
          ],
    );

export const GeneralSettings = Html.component({
  name: "GeneralSettings",
  model: Schema.Null,
  message: GeneralSettingsMessage,
  reads: { theme: ThemeProvider },
  restore: false,
}).make({
  init: () => null,
  update: ($, message) =>
    GeneralSettingsMessage.match(message, {
      PickedTheme: ({ preference }) =>
        $.send(ThemeProvider, ThemeProviderMessage.RequestedThemePreference({ preference })),
      ClickedCheckForUpdates: () =>
        $.send(AppUpdater, AppUpdaterRequests.RequestedCheckForUpdate()),
    }),
  view: (h) => {
    const supportsUpdates = import.meta.env.PROD;
    return h.div.class("contents").children(
      FrameCard(h, {
        title: "Appearance",
        children: [
          h.div.class("flex flex-wrap items-center justify-between gap-4").children(
            h.div
              .class("min-w-0")
              .children(
                h.p.class("text-sm font-medium").children("Theme"),
                h.p
                  .class("text-xs text-muted-foreground")
                  .children("System follows this device’s light or dark setting."),
              ),
            KitRadioGroup(h, {
              key: "theme",
              props: {
                items: THEME_OPTIONS.map(({ value }) => ({ value })),
                value: h.reads.theme.preference,
              },
              onEmit: {
                Picked: ({ value }) =>
                  decodeThemePreference(value).pipe((decoded) =>
                    decoded._tag === "Some"
                      ? GeneralSettingsMessage.PickedTheme({ preference: decoded.value })
                      : undefined,
                  ),
              },
              view: (group) =>
                group
                  .root(h.div.attr("aria-label", "Theme"))
                  .class("flex flex-row gap-3")
                  .children(
                    THEME_OPTIONS.map((option) =>
                      group
                        .radio({ element: h.button, value: option.value })
                        .key(option.value)
                        .class(
                          "group flex cursor-pointer flex-col items-center gap-1.5 outline-none",
                        )
                        .children(
                          h.span
                            .class(
                              "relative block h-14 w-18 overflow-hidden rounded-lg shadow-xs transition-shadow group-not-data-checked:opacity-80 group-focus-visible:ring-2 group-focus-visible:ring-ring group-data-checked:ring-2 group-data-checked:ring-primary/48 group-data-checked:ring-offset-1 group-data-checked:ring-offset-background",
                            )
                            .children(thumbnail(h, option.value)),
                          h.span
                            .class("text-xs group-not-data-checked:text-muted-foreground")
                            .children(option.label),
                        ),
                    ),
                  ),
            }),
          ),
        ],
      }),
      FrameCard(h, {
        title: "About Tabaaq",
        children: [
          h.dl
            .class("flex flex-col divide-y text-sm")
            .children(
              h.div
                .class("flex min-h-8 items-center justify-between gap-4", supportsUpdates && "pb-3")
                .children(
                  h.dt.class("text-muted-foreground").children("Version"),
                  h.dd.class("tabular-nums").children(`v${__APP_VERSION__}`),
                ),
              supportsUpdates &&
                h.div
                  .class("flex items-center justify-between gap-4 pt-3")
                  .children(
                    h.div
                      .class("min-w-0")
                      .children(
                        h.dt.children("Updates"),
                        h.dd
                          .class("text-xs text-muted-foreground")
                          .children("Asks GitHub if a newer desktop build is out."),
                      ),
                    Button(h, { size: "sm", variant: "outline" })
                      .class("shrink-0")
                      .on("click", GeneralSettingsMessage.ClickedCheckForUpdates())
                      .children(
                        Icon(h, ReloadIcon).attr("aria-hidden", "true"),
                        "Check for updates",
                      ),
                  ),
            ),
        ],
      }),
    );
  },
});
