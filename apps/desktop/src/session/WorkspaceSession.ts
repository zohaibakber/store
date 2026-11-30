import type { WorkspaceSnapshot } from "@store/contracts";

import {
  hasAuthenticatedWorkspace,
  hostAccess,
  type HostAccessPolicy,
  type OpenWorkspace,
  type Workspace,
} from "@/host-access";

import {
  deviceWorkspaceAfter,
  type DeviceWorkspace,
  type DeviceWorkspaceChange,
} from "./device-workspace";

export type WorkspaceSession = {
  readonly snapshot: WorkspaceSnapshot;
  readonly workspace: Workspace;
  readonly workspaces: ReadonlyArray<OpenWorkspace>;
};

export type WorkspaceChange =
  | { readonly _tag: "Session"; readonly snapshot: WorkspaceSnapshot }
  | { readonly _tag: "Selected"; readonly active: DeviceWorkspace["active"] }
  | { readonly _tag: "LocalCatalog"; readonly state: DeviceWorkspace["localCatalog"] };

export const accessOf = (device: DeviceWorkspace | null): HostAccessPolicy =>
  hostAccess({ current: () => device });

export const sessionOf = (
  snapshot: WorkspaceSnapshot,
  access: HostAccessPolicy,
): WorkspaceSession => ({
  snapshot,
  workspace: access.workspace(snapshot),
  workspaces: access.workspaces(snapshot),
});

export const deviceChangeOf = (
  change: WorkspaceChange,
  previous: WorkspaceSnapshot | null,
): DeviceWorkspaceChange => {
  switch (change._tag) {
    case "Session": {
      const organization = hasAuthenticatedWorkspace(change.snapshot);
      return {
        _tag: "Session",
        organization,
        signedIn: organization && previous !== null && !hasAuthenticatedWorkspace(previous),
      };
    }
    case "Selected":
    case "LocalCatalog":
      return change;
  }
};

export const recordFor = (
  device: DeviceWorkspace | null,
  change: DeviceWorkspaceChange,
): DeviceWorkspace | null => {
  const after = deviceWorkspaceAfter(device, change);
  return after === device ? null : after;
};
