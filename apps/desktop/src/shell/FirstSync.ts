import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { CloudDownloadIcon } from "@hugeicons/core-free-icons";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { isHalted, syncIssueOf } from "@/domain/SyncStatus";
import { SyncActivity } from "@/queries/SyncActivity";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";
import { Progress } from "@/ui/Progress";
import { Spinner } from "@/ui/Spinner";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

export const FirstSyncGateNoDeps = Html.component({
  name: "FirstSyncGate",
  model: Schema.Null,
  message: Schema.Never,
  slots: ["content"],
  reads: { status: WorkspaceStatus },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { status } = syncIssueOf(h.reads.status, h.queries.activity);
    const pending = Option.match(AsyncResult.value(h.queries.activity), {
      onNone: () => false,
      onSome: (read) => read.activity.firstSyncPending,
    });
    if (!pending || isHalted(status)) return h.slots.content;
    const transfer =
      h.reads.status.sync._tag === "running" ? h.reads.status.sync.transfer : undefined;
    const label =
      transfer === undefined || transfer.partsTotal <= 0
        ? null
        : `Part ${Math.min(transfer.partsDone + 1, transfer.partsTotal)} of ${transfer.partsTotal}`;
    return Empty(h)
      .attr("aria-busy", "true")
      .children(
        EmptyHeader(h).children(
          EmptyMedia(h, { variant: "icon" }).children(
            Icon(h, CloudDownloadIcon).attr("aria-hidden", "true"),
          ),
          EmptyTitle(h).children("Downloading your inventory"),
          EmptyDescription(h).children(
            "Products, stock and sales are saved on this device so the app keeps working offline.",
          ),
        ),
        transfer === undefined || label === null
          ? Spinner(h).attr("aria-label", "Downloading").attr("class", "size-5")
          : EmptyContent(h).children(
              Progress(h, {
                element: h.div.attr("aria-label", "Downloading"),
                key: "first-sync-progress",
                props: { max: transfer.partsTotal, value: transfer.partsDone, valueText: label },
              }),
              h.span.class("text-xs text-muted-foreground tabular-nums").children(label),
            ),
      );
  },
});

export const FirstSyncGate = FirstSyncGateNoDeps.pipe(Component.provide(SyncActivity.layer));
