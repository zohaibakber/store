import { DatabaseExportIcon, DatabaseRestoreIcon } from "@hugeicons/core-free-icons";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { fileRefusalMessage } from "@/host/file-refusal-copy";
import { CatalogCounts } from "@/host/workspace-backup";
import { catalogContents } from "@/lib/catalog-counts";
import { ShellClient } from "@/platform/ShellClient";
import { SessionProvider } from "@/session/SessionProvider";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import { Toast, ToastProvider } from "@/ui/Toast";
import { ClearSaleDrafts } from "@/workspace/SaleDraftsProvider";

const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;

const kilobytes = new Intl.NumberFormat(undefined, {
  style: "unit",
  unit: "kilobyte",
  maximumFractionDigits: 0,
});
const megabytes = new Intl.NumberFormat(undefined, {
  style: "unit",
  unit: "megabyte",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const fileSize = (bytes: number) =>
  bytes < MEGABYTE
    ? kilobytes.format(Math.max(1, bytes / KILOBYTE))
    : megabytes.format(bytes / MEGABYTE);

const BACKUP_FAILED = "Backup not saved";
const RESTORE_REFUSED = "This file cannot be restored";
const NOT_RESTORED = "Not restored";
const UNEXPECTED = "Something went wrong. Try again.";

const Activity = Schema.Literals(["idle", "backingUp", "choosing", "restoring"]);

const Staged = Schema.Struct({
  fileName: Schema.String,
  current: CatalogCounts,
  backup: CatalogCounts,
});

const BackUpOutcome = Schema.Union([
  Schema.TaggedStruct("saved", { fileName: Schema.String, bytes: Schema.Natural }),
  Schema.TaggedStruct("failed", { message: Schema.String }),
  Schema.TaggedStruct("cancelled", {}),
]);

const ChooseOutcome = Schema.Union([
  Schema.TaggedStruct("staged", {
    fileName: Schema.String,
    current: CatalogCounts,
    backup: CatalogCounts,
  }),
  Schema.TaggedStruct("failed", { message: Schema.String }),
  Schema.TaggedStruct("cancelled", {}),
]);

const ApplyOutcome = Schema.Union([
  Schema.TaggedStruct("restored", {}),
  Schema.TaggedStruct("failed", { message: Schema.String }),
]);

const BackupSettingsMessage = UiSchema.TaggedEnum({
  ClickedBackUp: {},
  ClickedRestore: {},
  RequestedCloseRestoreDialog: {},
  ClickedReplace: {},
  CompletedBackUp: { outcome: BackUpOutcome },
  CompletedChooseRestore: { outcome: ChooseOutcome },
  CompletedApplyRestore: { outcome: ApplyOutcome },
});

class BackUp extends Command.Service<BackUp>()("settings/BackUp", {
  success: BackupSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell.BackUp().pipe(
          Effect.catchTag("ReplicaFileRefused", (refusal) =>
            Effect.succeed({ _tag: "failed" as const, message: fileRefusalMessage(refusal) }),
          ),
          Effect.catch(() => Effect.succeed({ _tag: "failed" as const, message: UNEXPECTED })),
          Effect.map((outcome) => BackupSettingsMessage.CompletedBackUp({ outcome })),
        ),
    ),
  );
}

class ChooseRestore extends Command.Service<ChooseRestore>()("settings/ChooseRestore", {
  success: BackupSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell.ChooseRestore().pipe(
          Effect.catchTag("ReplicaFileRefused", (refusal) =>
            Effect.succeed({ _tag: "failed" as const, message: fileRefusalMessage(refusal) }),
          ),
          Effect.catch(() => Effect.succeed({ _tag: "failed" as const, message: UNEXPECTED })),
          Effect.map((outcome) => BackupSettingsMessage.CompletedChooseRestore({ outcome })),
        ),
    ),
  );
}

class ApplyRestore extends Command.Service<ApplyRestore>()("settings/ApplyRestore", {
  success: BackupSettingsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) => () =>
        shell.ApplyRestore().pipe(
          Effect.catchTag("ReplicaFileRefused", (refusal) =>
            Effect.succeed({ _tag: "failed" as const, message: fileRefusalMessage(refusal) }),
          ),
          Effect.catch(() => Effect.succeed({ _tag: "failed" as const, message: UNEXPECTED })),
          Effect.map((outcome) => BackupSettingsMessage.CompletedApplyRestore({ outcome })),
        ),
    ),
  );
}

class DiscardRestore extends Command.Service<DiscardRestore>()("settings/DiscardRestore") {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.DiscardRestore())),
  );
}

export const BackupSettingsNoDeps = Html.component({
  name: "BackupSettings",
  model: Schema.Struct({
    activity: Activity,
    staged: Schema.NullOr(Staged),
    confirming: Schema.Boolean,
  }),
  message: BackupSettingsMessage,
  reads: { session: SessionProvider },
  restore: false,
}).make({
  init: () => ({ activity: "idle", staged: null, confirming: false }),
  update: ($, message) => {
    const busy = $.model.activity !== "idle";
    const idle = $.evolve({ activity: "idle" });
    return BackupSettingsMessage.match(message, {
      ClickedBackUp: () =>
        busy ? $.model : $.evolve({ activity: "backingUp" }).run(BackUp.make()),
      ClickedRestore: () =>
        busy ? $.model : $.evolve({ activity: "choosing" }).run(ChooseRestore.make()),
      RequestedCloseRestoreDialog: () =>
        $.model.confirming ? $.evolve({ confirming: false }).run(DiscardRestore.make()) : $.model,
      ClickedReplace: () =>
        $.model.staged === null
          ? $.model
          : $.evolve({ confirming: false, activity: "restoring" }).run(ApplyRestore.make()),
      CompletedBackUp: ({ outcome }) => {
        switch (outcome._tag) {
          case "saved":
            return idle.send(
              ToastProvider,
              Toast.success({
                description: `${outcome.fileName}, ${fileSize(outcome.bytes)}`,
                id: "backup-saved",
                title: "Backup saved",
              }),
            );
          case "failed":
            return idle.send(
              ToastProvider,
              Toast.error({
                description: outcome.message,
                id: "backup-failed",
                title: BACKUP_FAILED,
              }),
            );
          case "cancelled":
            return idle;
        }
      },
      CompletedChooseRestore: ({ outcome }) => {
        switch (outcome._tag) {
          case "staged":
            return $.evolve({ activity: "idle", staged: outcome, confirming: true });
          case "failed":
            return idle.send(
              ToastProvider,
              Toast.error({
                description: outcome.message,
                id: "restore-refused",
                title: RESTORE_REFUSED,
              }),
            );
          case "cancelled":
            return idle;
        }
      },
      CompletedApplyRestore: ({ outcome }) => {
        switch (outcome._tag) {
          case "restored":
            return idle
              .send(
                ToastProvider,
                Toast.success({
                  description: `This device now holds the contents of ${$.model.staged?.fileName ?? "the backup"}.`,
                  id: "workspace-restored",
                  title: "Workspace restored",
                }),
              )
              .run(ClearSaleDrafts.make({ workspace: "local" }));
          case "failed":
            return idle.send(
              ToastProvider,
              Toast.error({
                description: outcome.message,
                id: "restore-failed",
                title: NOT_RESTORED,
              }),
            );
        }
      },
    });
  },
  view: (h, model) => {
    const workspace = h.reads.session.workspace;
    const offer =
      workspace._tag === "Local"
        ? {
            backUp:
              "Saves this device’s products, stock, sales and purchase orders to a file you choose. This is the only copy outside this device.",
            restore: "Replaces everything on this device with the contents of a backup file.",
            canBackUp: true,
            canRestore: true,
          }
        : workspace._tag === "Organization"
          ? {
              backUp: `Saves this device’s copy of ${workspace.organization.name}’s products, stock, sales and purchase orders to a file you choose.`,
              restore:
                "Only the workspace kept on this device can be restored from a file. An organization’s data comes back when you sign in.",
              canBackUp: true,
              canRestore: false,
            }
          : {
              backUp: "Open a workspace to back it up.",
              restore: "Open the workspace on this device to restore it.",
              canBackUp: false,
              canRestore: false,
            };
    const busy = model.activity !== "idle";
    const staged = model.staged;
    return h.div.class("contents").children(
      h.dl.class("flex flex-col divide-y text-sm").children(
        h.div.class("flex items-center justify-between gap-4 pb-3").children(
          h.div
            .class("min-w-0")
            .children(
              h.dt.children("Back up to file"),
              h.dd.class("text-xs text-muted-foreground").children(offer.backUp),
            ),
          Button(h, { loading: model.activity === "backingUp", size: "sm", variant: "outline" })
            .class("shrink-0")
            .disabled(!offer.canBackUp || busy)
            .on("click", BackupSettingsMessage.ClickedBackUp())
            .children(Icon(h, DatabaseExportIcon).attr("aria-hidden", "true"), "Back up"),
        ),
        h.div.class("flex items-center justify-between gap-4 pt-3").children(
          h.div
            .class("min-w-0")
            .children(
              h.dt.children("Restore from file"),
              h.dd.class("text-xs text-muted-foreground").children(offer.restore),
            ),
          Button(h, {
            loading: model.activity === "choosing" || model.activity === "restoring",
            size: "sm",
            variant: "outline",
          })
            .class("shrink-0")
            .disabled(!offer.canRestore || busy)
            .on("click", BackupSettingsMessage.ClickedRestore())
            .children(Icon(h, DatabaseRestoreIcon).attr("aria-hidden", "true"), "Restore"),
        ),
      ),
      AlertDialog(h, {
        key: "restore",
        props: { open: model.confirming },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => BackupSettingsMessage.RequestedCloseRestoreDialog(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div(
            AlertDialogPopup(h, dialog, {
              children: [
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, dialog).children("Replace everything on this device?"),
                  AlertDialogDescription(h, dialog).children(
                    staged === null
                      ? ""
                      : `This device has ${catalogContents(staged.current)}. They will be replaced by the ${catalogContents(staged.backup)} in ${staged.fileName}. Anything added since that backup is lost.`,
                  ),
                ),
                AlertDialogFooter(h).children(
                  Button(h, { element: dialog.close(h.button), variant: "ghost" }).children(
                    "Cancel",
                  ),
                  Button(h, { variant: "destructive" })
                    .on("click", BackupSettingsMessage.ClickedReplace())
                    .children("Replace"),
                ),
              ],
            }),
          ),
      }),
    );
  },
});

export const BackupSettings = BackupSettingsNoDeps.pipe(
  Component.provide([BackUp.layer, ChooseRestore.layer, ApplyRestore.layer, DiscardRestore.layer]),
);
