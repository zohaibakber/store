import { ReloadIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { RadioGroup as KitRadioGroup } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { THEME_OPTIONS, ThemePreference } from "@/domain/Theme";
import { SettingRow, SettingRows } from "@/settings/SettingRow";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { ThemeProvider, ThemeProviderMessage } from "@/shell/ThemeProvider";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";

const GeneralSettingsMessage = UiSchema.TaggedEnum({
  PickedTheme: { preference: ThemePreference },
  ClickedCheckForUpdates: {},
});

const isThemePreference = Schema.is(ThemePreference);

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
  update: {
    PickedTheme: ($, { preference }) =>
      $.send(ThemeProvider, ThemeProviderMessage.RequestedThemePreference({ preference })),
    ClickedCheckForUpdates: ($) => $.send(AppUpdater, AppUpdaterRequests.RequestedCheckForUpdate()),
  },
  view: (h) => {
    const supportsUpdates = import.meta.env.PROD;
    return h.div.class("contents").children(
      Card(h, {
        title: "Appearance",
        flush: true,
        children: [
          SettingRow(h, {
            title: "Theme",
            description: "System follows this device’s light or dark setting.",
            control: [
              KitRadioGroup(h, {
                key: "theme",
                props: {
                  items: THEME_OPTIONS.map(({ value }) => ({ value })),
                  value: h.reads.theme.preference,
                },
                onEmit: {
                  Picked: ({ value }) =>
                    isThemePreference(value)
                      ? GeneralSettingsMessage.PickedTheme({ preference: value })
                      : undefined,
                },
                view: (group) =>
                  group
                    .root(h.div.attr("aria-label", "Theme"))
                    .class("flex gap-4")
                    .children(
                      THEME_OPTIONS.map((option) =>
                        group
                          .radio({ element: h.button, value: option.value })
                          .key(option.value)
                          .class(
                            "group flex cursor-pointer flex-col items-center gap-2 outline-none",
                          )
                          .children(
                            h.span
                              .class(
                                "relative block h-14 w-18 overflow-hidden rounded-md outline-2 outline-offset-2 outline-transparent group-focus-visible:outline-ring group-data-checked:outline-primary",
                              )
                              .children(thumbnail(h, option.value)),
                            h.span
                              .class("text-xs group-not-data-checked:text-muted-foreground")
                              .children(option.label),
                          ),
                      ),
                    ),
              }),
            ],
          }),
        ],
      }),
      Card(h, {
        title: "About Tabaaq",
        flush: true,
        children: [
          SettingRows(h, [
            SettingRow(h, {
              title: "Version",
              control: [
                h.span.class("text-muted-foreground tabular-nums").children(`v${__APP_VERSION__}`),
              ],
            }),
            supportsUpdates &&
              SettingRow(h, {
                title: "Updates",
                description: "Asks GitHub if a newer desktop build is out.",
                control: [
                  Button(h, { variant: "outline" })
                    .on("click", GeneralSettingsMessage.ClickedCheckForUpdates())
                    .children(Icon(h, ReloadIcon), "Check for updates"),
                ],
              }),
          ]),
        ],
      }),
    );
  },
});
