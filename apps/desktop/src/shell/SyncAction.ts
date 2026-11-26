import { Command, Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { RefreshCwIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { isRetryable, syncIssueOf } from "@/domain/SyncStatus";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { Button } from "@/ui/Button";
import { RetrySync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SyncActionMessage = UiSchema.TaggedEnum({
  ClickedSyncAction: {},
});

const SyncActionModel = Schema.Struct({ acknowledged: Schema.Array(Schema.String) });

export const SyncActionNoDeps = Html.component({
  name: "SyncAction",
  model: SyncActionModel,
  message: SyncActionMessage,
  reads: { status: WorkspaceStatus },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: () => ({ acknowledged: [] }),
  update: ($) => {
    const { status, key } = syncIssueOf($.reads.status, $.queries.activity);
    if (status._tag === "rejected") {
      return $.model.acknowledged.includes(key)
        ? $.model
        : $.evolve({ acknowledged: (keys) => [...keys, key].slice(-16) });
    }
    if (status._tag === "updateRequired") {
      return $.send(AppUpdater, AppUpdaterRequests.RequestedCheckForUpdate());
    }
    return $.run(RetrySync.make().pipe(Command.asNoop));
  },
  view: (h, model) => {
    const { status, issue, label, key } = syncIssueOf(h.reads.status, h.queries.activity);
    if (issue === null || (status._tag === "rejected" && model.acknowledged.includes(key))) {
      return h.div.class("contents");
    }
    const retryable = isRetryable(status);
    const action =
      status._tag === "rejected"
        ? `${label} Click to dismiss.`
        : retryable
          ? `${label} Click to try again.`
          : label;
    return h.div.class("contents").children(
      Button(h, { size: "icon-sm", variant: "ghost" })
        .attr("aria-label", action)
        .attr("title", action)
        .on("click", SyncActionMessage.ClickedSyncAction())
        .children(
          Icon(h, retryable || status._tag === "rejected" ? issue.icon : RefreshCwIcon, {
            class: issue.tone,
          }).attr("aria-hidden", "true"),
        ),
    );
  },
});

export const SyncAction = SyncActionNoDeps.pipe(Component.provide(SyncActivity.layer));
