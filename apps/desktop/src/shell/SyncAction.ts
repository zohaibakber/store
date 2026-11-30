import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { RefreshCwIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { isRetryable, syncIssueOf } from "@/domain/SyncStatus";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { Button } from "@/ui/Button";
import {
  RejectionAcknowledgements,
  RejectionAcknowledgementsRequests,
} from "@/workspace/RejectionAcknowledgements";
import { RetrySync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SyncActionMessage = UiSchema.TaggedEnum({ ClickedSyncAction: {} });

export const SyncActionNoDeps = Html.component({
  name: "SyncAction",
  model: Schema.Struct({}),
  message: SyncActionMessage,
  reads: { acknowledged: RejectionAcknowledgements, status: WorkspaceStatus },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: ($, message) =>
    SyncActionMessage.match(message, {
      ClickedSyncAction: () => {
        const { status, key } = syncIssueOf($.reads.status, $.queries.activity);
        if (status._tag === "rejected") {
          return $.send(
            RejectionAcknowledgements,
            RejectionAcknowledgementsRequests.RequestedAcknowledgeRejection({ key }),
          );
        }
        if (status._tag === "updateRequired") {
          return $.send(AppUpdater, AppUpdaterRequests.RequestedCheckForUpdate());
        }
        return $.run(RetrySync.make());
      },
    }),
  view: (h) => {
    const { status, issue, label, key } = syncIssueOf(h.reads.status, h.queries.activity);
    if (issue === null || (status._tag === "rejected" && h.reads.acknowledged.includes(key))) {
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
