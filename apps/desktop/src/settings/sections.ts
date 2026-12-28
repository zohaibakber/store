import type { StaffState } from "@store/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const settingsSections = [
  "account",
  "organization",
  "receipts",
  "data",
  "general",
  "staff",
] as const;

export const SettingsSection = Schema.Literals(settingsSections);
export type SettingsSection = typeof SettingsSection.Type;

export const defaultSettingsSection: SettingsSection = "account";

const decodeSettingsSection = Schema.decodeUnknownOption(SettingsSection);

export const settingsSectionTitle = (section: SettingsSection): string => {
  switch (section) {
    case "staff":
      return "Staff";
    case "account":
      return "Account";
    case "organization":
      return "Organization";
    case "receipts":
      return "Receipts";
    case "data":
      return "Data";
    case "general":
      return "General";
  }
};

export const settingsBreadcrumb = (section: string | undefined): string => {
  return Option.match(decodeSettingsSection(section), {
    onNone: () => "Settings",
    onSome: settingsSectionTitle,
  });
};

/** Staff keeps its place in the list whether PINs are on or off. */
const showsStaff = (staff: StaffState): boolean =>
  staff._tag === "solo" || (staff._tag === "unlocked" && staff.actor.role === "owner");

export const availableSettingsSections = (
  signedIn: boolean,
  staff: StaffState,
): ReadonlyArray<SettingsSection> =>
  settingsSections.filter(
    (section) =>
      (section !== "organization" || signedIn) && (section !== "staff" || showsStaff(staff)),
  );
