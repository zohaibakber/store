import { Command, Router, type View } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  Building03Icon,
  Database01Icon,
  Invoice03Icon,
  Settings01Icon,
  UserCircleIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon, type IconData } from "@/components/Icon";
import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import {
  defaultSettingsSection,
  settingsSectionTitle,
  type SettingsSection as Section,
} from "@/components/settings/sections";
import { AppRoute } from "@/routes";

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

export const SettingsLayout = <M, R, const C extends View.Children<M, R>>(
  h: Html.H<M>,
  options: {
    readonly section: Section;
    readonly sections: ReadonlyArray<Section>;
    readonly children: C;
  },
) =>
  PageLayout(h).children(
    PageToolbar(h).children(PageHeading(h).class("me-auto").children("Settings")),
    h.div.class("@container w-full").children(
      h.div.class("flex flex-col @min-[55rem]:flex-row").children(
        h.nav
          .attr("aria-label", "Settings")
          .class(
            "mb-2 scrollbar-none overflow-x-auto border-b @min-[55rem]:sticky @min-[55rem]:top-4 @min-[55rem]:me-10 @min-[55rem]:mb-0 @min-[55rem]:w-44 @min-[55rem]:shrink-0 @min-[55rem]:self-start @min-[55rem]:overflow-visible @min-[55rem]:border-s @min-[55rem]:border-b-0",
          )
          .children(
            h.div
              .class(
                "flex w-max min-w-full gap-0.5 py-1 @min-[55rem]:w-full @min-[55rem]:flex-col @min-[55rem]:gap-0 @min-[55rem]:px-0.5 @min-[55rem]:py-0",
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
                      "relative flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-2.5 aria-[current=page]:after:-bottom-1 aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-primary @min-[55rem]:aria-[current=page]:after:inset-x-auto @min-[55rem]:aria-[current=page]:after:inset-y-0 @min-[55rem]:aria-[current=page]:after:-left-1 @min-[55rem]:aria-[current=page]:after:h-auto @min-[55rem]:aria-[current=page]:after:w-0.5 sm:h-8",
                    )
                    .children(
                      Icon(h, sectionIcon(item), { class: "size-4" }).attr("aria-hidden", "true"),
                      settingsSectionTitle(item),
                    ),
                ),
              ),
          ),
        h.div
          .class("max-w-3xl min-w-0 flex-1")
          .children(h.div.class("flex flex-col gap-4").children(options.children)),
      ),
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
