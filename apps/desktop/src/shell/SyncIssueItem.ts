import { RefreshCwIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { isRetryable, syncIssueOf } from "@/domain/SyncStatus";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/ui/Sidebar";
import {
  RejectionAcknowledgements,
  RejectionAcknowledgementsRequests,
} from "@/workspace/RejectionAcknowledgements";
import { RetrySync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SyncIssueItemMessage = UiSchema.TaggedEnum({ ClickedSyncIssue: {} });

export const SyncIssueItem = Html.component({
  name: "SyncIssueItem",
  model: Schema.Struct({}),
  message: SyncIssueItemMessage,
  reads: { acknowledged: RejectionAcknowledgements, status: WorkspaceStatus },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: {
    ClickedSyncIssue: ($) => {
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
  },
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
    return SidebarMenu(h).children(
      SidebarMenuItem(h).children(
        SidebarMenuButton(h, {
          element: h.button.attrs({ "aria-label": action, title: action, type: "button" }),
        })
          .on("click", SyncIssueItemMessage.ClickedSyncIssue())
          .children(
            Icon(h, retryable || status._tag === "rejected" ? issue.icon : RefreshCwIcon, {
              class: issue.tone,
            }),
            h.span.children(label),
          ),
      ),
    );
  },
});
