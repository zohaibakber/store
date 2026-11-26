import { Building03Icon, ComputerIcon } from "@hugeicons/core-free-icons";

import type { OpenWorkspace, Workspace } from "@/host-access";
import type { DeviceWorkspace } from "@/session/device-workspace";

export const workspaceName = (workspace: Workspace): string => {
  switch (workspace._tag) {
    case "None":
      return "Tabaaq";
    case "Local":
      return "This device";
    case "Organization":
      return workspace.organization.name;
  }
};

export const workspaceChoice = (workspace: OpenWorkspace): DeviceWorkspace["active"] => {
  switch (workspace._tag) {
    case "Local":
      return "local";
    case "Organization":
      return "organization";
  }
};

export const workspaceIcon = (workspace: OpenWorkspace) => {
  switch (workspace._tag) {
    case "Local":
      return ComputerIcon;
    case "Organization":
      return Building03Icon;
  }
};
