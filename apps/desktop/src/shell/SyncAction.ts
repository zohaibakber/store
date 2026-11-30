import { Command, Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { RefreshCwIcon } from "@hugeicons/core-free-icons";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { isRetryable, syncIssueOf } from "@/domain/SyncStatus";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppUpdater, AppUpdaterRequests } from "@/shell/AppUpdater";
import { Button } from "@/ui/Button";
import { RetrySync } from "@/workspace/SyncCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const ACKNOWLEDGED_KEY = "store.acknowledged-rejections";
const MAX_ACKNOWLEDGED = 16;

const Acknowledged = Schema.Array(Schema.String);

const SyncActionMessage = UiSchema.TaggedEnum({
  CompletedLoadAcknowledged: { keys: Acknowledged },
  ClickedSyncAction: {},
});

const SyncActionModel = Schema.Struct({ acknowledged: Acknowledged });

class LoadAcknowledged extends Command.Service<LoadAcknowledged>()("shell/LoadAcknowledged", {
  success: SyncActionMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Acknowledged);
      return () =>
        store.get(ACKNOWLEDGED_KEY).pipe(
          Effect.map(Option.getOrElse((): ReadonlyArray<string> => [])),
          Effect.orElseSucceed((): ReadonlyArray<string> => []),
          Effect.map((keys) => SyncActionMessage.CompletedLoadAcknowledged({ keys })),
        );
    }),
  );
}

class SaveAcknowledged extends Command.Service<SaveAcknowledged>()("shell/SaveAcknowledged", {
  args: { keys: Acknowledged },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Acknowledged);
      return ({ keys }) => Effect.ignore(store.set(ACKNOWLEDGED_KEY, keys));
    }),
  );
}

export const SyncActionNoDeps = Html.component({
  name: "SyncAction",
  model: SyncActionModel,
  message: SyncActionMessage,
  reads: { status: WorkspaceStatus },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: ($) => $.set({ acknowledged: [] }).run(LoadAcknowledged.make()),
  update: ($, message) =>
    SyncActionMessage.match(message, {
      CompletedLoadAcknowledged: ({ keys }) =>
        $.evolve({ acknowledged: (current) => [...new Set([...keys, ...current])] }),
      ClickedSyncAction: () => {
        const { status, key } = syncIssueOf($.reads.status, $.queries.activity);
        if (status._tag === "rejected") {
          if ($.model.acknowledged.includes(key)) return $.model;
          const keys = [...$.model.acknowledged, key].slice(-MAX_ACKNOWLEDGED);
          return $.evolve({ acknowledged: keys }).run(SaveAcknowledged.make({ keys }));
        }
        if (status._tag === "updateRequired") {
          return $.send(AppUpdater, AppUpdaterRequests.RequestedCheckForUpdate());
        }
        return $.run(RetrySync.make());
      },
    }),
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

export const SyncAction = SyncActionNoDeps.pipe(
  Component.provide([SyncActivity.layer, LoadAcknowledged.layer, SaveAcknowledged.layer]),
);
