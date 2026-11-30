import { permits, type StaffPermission, type StaffState } from "@store/contracts";
import * as Option from "effect/Option";

const NO_STAFF: StaffState = { _tag: "disabled" };

export const staffAllows = (staff: Option.Option<StaffState>, permission: StaffPermission) =>
  permits(
    Option.getOrElse(staff, () => NO_STAFF),
    permission,
  );
