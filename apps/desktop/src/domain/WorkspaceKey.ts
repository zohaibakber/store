import { LOCAL_ORGANIZATION_ID } from "@store/contracts";

export const workspaceKeyOf = (scope: { readonly organizationId: string }): string =>
  scope.organizationId === LOCAL_ORGANIZATION_ID ? "local" : `organization.${scope.organizationId}`;
