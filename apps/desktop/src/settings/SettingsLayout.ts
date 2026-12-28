import {
  Building03Icon,
  Database01Icon,
  Invoice03Icon,
  Settings01Icon,
  UserCircleIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";
import { Command, Router, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon, type IconData } from "@/components/Icon";
import { PageHeading, PageLayout, PageHeader } from "@/components/PageLayout";
import { AppRoute } from "@/routes";
import {
  defaultSettingsSection,
  settingsSectionTitle,
  type SettingsSection as Section,
} from "@/settings/sections";

const sectionIcon = (section: Section): IconData => {
  switch (section) {
    case "staff":
      return UserGroupIcon;
    case "account":
      return UserCircleIcon;
    case "organization":
      return Building03Icon;
    case "receipts":
      return Invoice03Icon;
    case "data":
      return Database01Icon;
    case "general":
      return Settings01Icon;
  }
};

export const SettingsLayout = <M, R>(
  h: Html.H<M>,
  options: {
    readonly section: Section;
    readonly sections: ReadonlyArray<Section>;
    readonly children: View.Children<M, R>;
  },
) =>
  PageLayout(h, { width: "wide" }).children(
    PageHeader(h).children(PageHeading(h).children("Settings")),
    h.div.class("flex flex-col gap-4 lg:flex-row lg:gap-8").children(
      h.nav
        .attr("aria-label", "Settings")
        .class(
          "flex flex-wrap gap-1 lg:sticky lg:top-14 lg:w-44 lg:shrink-0 lg:flex-col lg:self-start",
        )
        .children(
          options.sections.map((item) =>
            h.a
              .key(item)
              .attrs({
                "aria-current": item === options.section ? "page" : undefined,
                href: AppRoute.print(AppRoute.SettingsSection({ params: { section: item } })),
              })
              .class(
                "focus-ring flex h-8 items-center gap-2 rounded-md px-2 text-sm whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground",
              )
              .children(Icon(h, sectionIcon(item)), settingsSectionTitle(item)),
          ),
        ),
      h.div.class("flex max-w-3xl min-w-0 flex-1 flex-col gap-4").children(options.children),
    ),
  );

export const SectionRedirect = Html.component({
  name: "SectionRedirect",
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: ($) =>
    $.set(null).run(
      Router.replace(
        AppRoute,
        AppRoute.SettingsSection({ params: { section: defaultSettingsSection } }),
      ).pipe(Command.asNoop),
    ),
  update: ($) => $.model,
  view: (h) => h.div.class("contents"),
});
