import { Command, Component, Router, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { CommandMenu } from "@/command-menu/CommandMenu";
import { CommandMenuProvider } from "@/command-menu/CommandMenuProvider";
import { parkedSaleCount } from "@/lib/sale-drafts";
import { ShellClient } from "@/platform/ShellClient";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { AppSidebar } from "@/shell/AppSidebar";
import { NavHistory } from "@/shell/NavHistory";
import { PublishOffer } from "@/shell/PublishOffer";
import { SiteBreadcrumbs } from "@/shell/SiteBreadcrumbs";
import { SyncAction } from "@/shell/SyncAction";
import { TitleBar, TitleBarEnd, TitleBarSearch, TitleBarStart } from "@/shell/TitleBar";
import { WindowControls } from "@/shell/WindowControls";
import { StaffGate } from "@/staff/StaffGate";
import { Separator } from "@/ui/Separator";
import { SidebarInset, SidebarProvider, SidebarTrigger, SidebarWrapper } from "@/ui/Sidebar";
import {
  LoadAcknowledged,
  RejectionAcknowledgements,
  SaveAcknowledged,
} from "@/workspace/RejectionAcknowledgements";
import { SaleDraftsProvider, SaleDraftsProviderMessage } from "@/workspace/SaleDraftsProvider";
import { LockStaff } from "@/workspace/StaffCommands";
import { StockPolicyProvider } from "@/workspace/StockPolicyProvider";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SIDEBAR_OPEN_KEY = "store.sidebar-open";

const AppShellMessage = UiSchema.TaggedEnum({
  CompletedLoadSidebarOpen: { open: Schema.Boolean },
  ChangedSidebarOpen: { open: Schema.Boolean },
  ChangedMovingPublish: { moving: Schema.Boolean },
  ChangedNarrowWindow: { narrow: Schema.Boolean },
  ClickedNavigationLink: {},
  RequestedStartSale: {},
  RequestedLockStaff: {},
});

class LoadSidebarOpen extends Command.Service<LoadSidebarOpen>()("shell/LoadSidebarOpen", {
  success: AppShellMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Schema.Boolean);
      return () =>
        store.get(SIDEBAR_OPEN_KEY).pipe(
          Effect.map(Option.getOrElse(() => false)),
          Effect.orElseSucceed(() => false),
          Effect.map((open) => AppShellMessage.CompletedLoadSidebarOpen({ open })),
        );
    }),
  );
}

class SaveSidebarOpen extends Command.Service<SaveSidebarOpen>()("shell/SaveSidebarOpen", {
  args: { open: Schema.Boolean },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Schema.Boolean);
      return ({ open }) => Effect.ignore(store.set(SIDEBAR_OPEN_KEY, open));
    }),
  );
}

const newSaleRequests = Stream.unwrap(
  Effect.map(ShellClient, (shell) => shell.NewSale().pipe(Stream.orDie)),
);

export const AppShellNoDeps = Html.component({
  name: "AppShell",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ open: Schema.Boolean, narrow: Schema.Boolean, moving: Schema.Boolean }),
  message: AppShellMessage,
  slots: ["content"],
  reads: {
    drafts: SaleDraftsProvider,
    policy: StockPolicyProvider,
    session: SessionProvider,
    status: WorkspaceStatus,
  },
}).make({
  init: ($) => $.set({ open: false, narrow: false, moving: false }).run(LoadSidebarOpen.make()),
  update: ($, message) =>
    AppShellMessage.match(message, {
      CompletedLoadSidebarOpen: ({ open }) => $.evolve({ open: $.model.narrow ? false : open }),
      ChangedSidebarOpen: ({ open }) => $.evolve({ open }).run(SaveSidebarOpen.make({ open })),
      ChangedMovingPublish: ({ moving }) => $.evolve({ moving }),
      ChangedNarrowWindow: ({ narrow }) =>
        $.evolve({ narrow, open: narrow ? false : $.model.open }),
      ClickedNavigationLink: () =>
        $.model.narrow && $.model.open ? $.evolve({ open: false }) : $.model,
      RequestedStartSale: () =>
        $.props.route._tag === "NewInvoice"
          ? $.send(SaleDraftsProvider, SaleDraftsProviderMessage.RequestedOpenSaleDraft())
          : $.run(Router.push(AppRoute, AppRoute.NewInvoice()).pipe(Command.asNoop)),
      RequestedLockStaff: () => $.run(LockStaff.make()),
    }),
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(width < 64rem)", (narrow) =>
      AppShellMessage.ChangedNarrowWindow({ narrow }),
    ),
    HtmlSubscription.shortcuts(
      [
        { key: "n", message: AppShellMessage.RequestedStartSale(), mod: true, whileTyping: true },
        { key: "l", message: AppShellMessage.RequestedLockStaff(), mod: true, whileTyping: true },
      ],
      { capture: true },
    ),
    Subscription.make(
      "new-sale",
      newSaleRequests.pipe(Stream.map(() => AppShellMessage.RequestedStartSale())),
    ),
  ],
  view: (h, model) => {
    const { route } = h.props;
    const staff = Option.getOrElse(h.reads.status.staff, () => ({ _tag: "disabled" }) as const);
    const parked =
      h.reads.drafts.drafts === null
        ? 0
        : parkedSaleCount(h.reads.drafts.drafts, route._tag === "NewInvoice");
    const { snapshot: _snapshot, workspace, workspaces } = h.reads.session;
    const target =
      workspace._tag === "Organization" &&
      workspace.organization.role === "owner" &&
      workspaces.some((open) => open._tag === "Local")
        ? workspace.organization
        : null;
    const sidebar = SidebarProvider(h, {
      key: "sidebar",
      onEmit: { RequestedOpen: ({ open }) => AppShellMessage.ChangedSidebarOpen({ open }) },
      props: { open: model.open },
      view: (sidebar) =>
        SidebarWrapper(h)
          .attr("data-app-shell", "")
          .class(
            "h-svh min-h-0 flex-col overflow-hidden max-lg:**:data-[slot=sidebar-gap]:w-(--sidebar-width-icon) max-lg:[&_[data-state=expanded]_[data-slot=sidebar-container]]:z-20 max-lg:[&_[data-state=expanded]_[data-slot=sidebar-container]]:shadow-lg",
          )
          .children(
            TitleBar(h).children(
              TitleBarStart(h).children(
                SidebarTrigger(h, { key: "trigger" }),
                NavHistory(h, { key: "history" }),
                Separator(h, { class: "h-4", orientation: "vertical" }),
                SiteBreadcrumbs(h, { key: "breadcrumbs", props: { route } }),
              ),
              TitleBarSearch(h, { key: "search" }),
              TitleBarEnd(h).children(
                SyncAction(h, { key: "sync-action" }),
                WindowControls(h, { key: "window-controls" }),
              ),
            ),
            h.div.class("flex min-h-0 flex-1").children(
              AppSidebar(h, {
                moving: model.moving,
                onNavigate: AppShellMessage.ClickedNavigationLink(),
                parked,
                policy: h.reads.policy,
                route,
                staff,
                state: sidebar.state,
              }),
              SidebarInset(h)
                .class("min-h-0 scrollbar-none overflow-y-auto")
                .attr("data-scroll-restoration-id", "app-content")
                .children(
                  target !== null &&
                    PublishOffer(h, {
                      key: `publish-${target.id}`,
                      onEmit: {
                        ChangedMoving: ({ moving }) =>
                          AppShellMessage.ChangedMovingPublish({ moving }),
                      },
                      props: { organization: target },
                    }),
                  h.slots.content,
                ),
            ),
          ),
    });
    const content = RejectionAcknowledgements(h, {
      key: "rejection-acknowledgements",
      view: () =>
        CommandMenuProvider(h, {
          key: "command-menu",
          view: ({ open }) =>
            h.div
              .class("contents")
              .children(sidebar, CommandMenu(h, { key: "menu", props: { open, route } })),
        }),
    });
    return StaffGate(h, { key: "staff-gate", slots: { content } });
  },
});

export const AppShell = AppShellNoDeps.pipe(
  Component.provide([
    LoadSidebarOpen.layer,
    SaveSidebarOpen.layer,
    LoadAcknowledged.layer,
    SaveAcknowledged.layer,
  ]),
);
