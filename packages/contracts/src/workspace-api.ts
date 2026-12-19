import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";

import { WorkspaceSnapshot } from "./workspace";

export const WorkspaceHttpApi = HttpApi.make("WorkspaceHttpApi").add(
  HttpApiGroup.make("auth").add(
    HttpApiEndpoint.get("session", "/api/auth/session", { success: WorkspaceSnapshot }),
  ),
);
