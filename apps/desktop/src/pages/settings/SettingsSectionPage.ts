import { Head } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  availableSettingsSections,
  SettingsSection,
  staffSectionPlace,
} from "@/components/settings/sections";
import { titleOf } from "@/domain/RouteMeta";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { AccountSettings } from "@/settings/AccountSettings";
import { DataSettings } from "@/settings/DataSettings";
import { GeneralSettings } from "@/settings/GeneralSettings";
import { OrganizationSettings } from "@/settings/OrganizationSettings";
import { ReceiptSettings } from "@/settings/ReceiptSettings";
import { SectionRedirect, SettingsLayout } from "@/settings/SettingsLayout";
import { StaffSettings } from "@/settings/StaffSettings";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const decodeSection = Schema.decodeUnknownOption(SettingsSection);

export const SettingsSectionPageNoDeps = Html.component({
  name: "SettingsSectionPage",
  props: Schema.Struct({ route: AppRoute.subset(["SettingsSection"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: SessionProvider, status: WorkspaceStatus },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h) => {
    const staff = Option.getOrNull(h.reads.status.staff);
    if (staff === null) return h.div.class("contents");
    const signedIn = h.reads.session.snapshot.status === "authenticated";
    const sections = availableSettingsSections(signedIn, staffSectionPlace(staff));
    const section = decodeSection(h.props.route.params.section);
    if (Option.isNone(section) || !sections.includes(section.value)) {
      return SectionRedirect(h, { key: "redirect" });
    }
    const layout = { section: section.value, sections };
    switch (section.value) {
      case "staff":
        return SettingsLayout(h, { ...layout, children: [StaffSettings(h, { key: "staff" })] });
      case "account":
        return SettingsLayout(h, { ...layout, children: [AccountSettings(h, { key: "account" })] });
      case "organization":
        return SettingsLayout(h, {
          ...layout,
          children: [OrganizationSettings(h, { key: "organization" })],
        });
      case "receipts":
        return SettingsLayout(h, {
          ...layout,
          children: [ReceiptSettings(h, { key: "receipts" })],
        });
      case "data":
        return SettingsLayout(h, { ...layout, children: [DataSettings(h, { key: "data" })] });
      case "general":
        return SettingsLayout(h, { ...layout, children: [GeneralSettings(h, { key: "general" })] });
    }
  },
});

export const SettingsSectionPage = SettingsSectionPageNoDeps;
