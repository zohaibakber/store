import { SyncBadRequest, syncGroup } from "@store/contracts/sync/api";
import { WorkspaceHttpApi } from "@store/contracts/workspace-api";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as Schema from "effect/Schema";

import { OrganizationAuth } from "../auth/organization";

export class MalformedRequest extends HttpApiMiddleware.Service<MalformedRequest>()(
  "@store/server/MalformedRequest",
  { error: SyncBadRequest },
) {}

const Health = Schema.Struct({ ok: Schema.Boolean });

const system = HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/api/health", { success: Health }),
);

export const StoreApi = HttpApi.make("StoreApi")
  .add(system, syncGroup.middleware(OrganizationAuth))
  .addHttpApi(WorkspaceHttpApi)
  .middleware(MalformedRequest);
