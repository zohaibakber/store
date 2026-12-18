import {
  MAX_STAFF_NAME_LENGTH,
  MAX_STAFF_PIN_LENGTH,
  MIN_STAFF_PIN_LENGTH,
  StaffPin,
  type StaffMember,
  type StaffPermission,
  type StaffRole,
} from "@store/contracts";
import * as Equal from "effect/Equal";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type { AppRoute } from "@/routes";

export const staffRoleLabel = (role: StaffRole): string => {
  switch (role) {
    case "owner":
      return "Owner";
    case "manager":
      return "Manager";
    case "cashier":
      return "Cashier";
  }
};

export type LandingPath = "/" | "/invoices/new";

export const landingPath = (role: StaffRole): LandingPath =>
  role === "cashier" ? "/invoices/new" : "/";

const ROUTE_PERMISSIONS = {
  Home: "viewReports",
  SignIn: "sell",
  Categories: "manageStock",
  Suppliers: "manageStock",
  Restock: "manageStock",
  Products: "sell",
  NewProduct: "manageStock",
  Product: "sell",
  EditProduct: "manageStock",
  Invoices: "sell",
  NewInvoice: "sell",
  Invoice: "sell",
  Purchases: "manageStock",
  Purchase: "manageStock",
  Settings: "manageShop",
  SettingsSection: "manageShop",
  KitGallery: "sell",
  NotFound: "sell",
} satisfies Record<AppRoute["_tag"], StaffPermission>;

export const routePermission = (route: AppRoute): StaffPermission => ROUTE_PERMISSIONS[route._tag];

export const ownerFirst = (staff: ReadonlyArray<StaffMember>): ReadonlyArray<StaffMember> => [
  ...staff.filter((member) => member.role === "owner"),
  ...staff.filter((member) => member.role !== "owner"),
];

export const Secret = Schema.Redacted(Schema.String);
export type Secret = typeof Secret.Type;

export const EMPTY_SECRET = Redacted.make("");

const isStaffPin = Schema.is(StaffPin);

export const PIN_HINT = `Use ${MIN_STAFF_PIN_LENGTH} to ${MAX_STAFF_PIN_LENGTH} digits.`;

export const pinDigits = (value: string): string =>
  value.replace(/\D/gu, "").slice(0, MAX_STAFF_PIN_LENGTH);

export const isPin = (pin: Secret): boolean => isStaffPin(Redacted.value(pin));

export const newPinProblem = (pin: Secret, again: Secret): string | null =>
  !isPin(pin) ? PIN_HINT : !Equal.equals(pin, again) ? "The two PINs do not match." : null;

export const nameProblem = (name: string): string | null => {
  const trimmed = name.trim();
  return trimmed === ""
    ? "Enter a name."
    : trimmed.length > MAX_STAFF_NAME_LENGTH
      ? `Use ${MAX_STAFF_NAME_LENGTH} characters or fewer.`
      : null;
};
