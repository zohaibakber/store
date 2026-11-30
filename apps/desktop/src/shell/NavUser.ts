import { Command, Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  ComputerIcon,
  LockIcon,
  Login01Icon,
  LogoutIcon,
  SettingsIcon,
} from "@hugeicons/core-free-icons";
import { permits, type StaffMember } from "@store/contracts";
import { initials } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Icon, type IconData } from "@/components/Icon";
import { staffRoleLabel } from "@/components/staff/access";
import { syncIssueOf } from "@/domain/SyncStatus";
import { THEME_OPTIONS } from "@/domain/Theme";
import { ShellClient } from "@/platform/ShellClient";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { ThemeProvider, ThemeProviderMessage } from "@/shell/ThemeProvider";
import { Avatar } from "@/ui/Avatar";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuLinkItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
} from "@/ui/Menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/ui/Sidebar";
import { PublishProvider, isMoving } from "@/workspace/PublishProvider";
import { RejectionAcknowledgements } from "@/workspace/RejectionAcknowledgements";
import { LockStaff } from "@/workspace/StaffCommands";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const NavUserMessage = UiSchema.TaggedEnum({
  RequestedOpenAccountMenu: {},
  RequestedCloseAccountMenu: {},
  PickedAccountItem: { value: Schema.String },
});

export class SignOut extends Command.Service<SignOut>()("auth/SignOut") {
  static readonly layer = this.toLayer(
    Effect.map(ShellClient, (shell) => () => Effect.ignore(shell.AuthSignOut())),
  );
}

const noop = () => undefined;

type Face =
  | { readonly _tag: "Initials"; readonly text: string; readonly image?: string | null | undefined }
  | { readonly _tag: "Glyph"; readonly icon: IconData };

const avatar = <M>(h: Html.H<M>, face: Face, size: "size-5" | "size-8") =>
  face._tag === "Initials" && face.image != null
    ? Avatar(h, {
        alt: "",
        class: ["bg-muted", size, size === "size-5" && "-mx-0.5"],
        fallback: [face.text],
        key: `avatar-${size}`,
        props: { src: face.image },
      })
    : h.span
        .class(
          "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-medium select-none",
          size,
          size === "size-5" && "-mx-0.5",
        )
        .children(face._tag === "Initials" ? face.text : Icon(h, face.icon, { class: "size-4" }));

interface Identity {
  readonly name: string;
  readonly detail: string;
  readonly face: Face;
}

export const NavUserNoDeps = Html.component({
  name: "NavUser",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: NavUserMessage,
  reads: {
    acknowledged: RejectionAcknowledgements,
    publish: PublishProvider,
    session: SessionProvider,
    status: WorkspaceStatus,
    theme: ThemeProvider,
  },
  queries: { activity: { query: SyncActivity, args: () => ({}) } },
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    NavUserMessage.match(message, {
      RequestedOpenAccountMenu: () => $.evolve({ open: true }),
      RequestedCloseAccountMenu: () => $.evolve({ open: false }),
      PickedAccountItem: ({ value }) => {
        const closed = $.evolve({ open: false });
        if (value === "lock") return closed.run(LockStaff.make());
        if (value === "sign-out") return closed.run(SignOut.make());
        const preference = THEME_OPTIONS.find((option) => option.value === value);
        return preference === undefined
          ? closed
          : $.send(
              ThemeProvider,
              ThemeProviderMessage.RequestedThemePreference({ preference: preference.value }),
            );
      },
    }),
  view: (h, model) => {
    const { snapshot, workspace } = h.reads.session;
    const staff = Option.getOrElse(h.reads.status.staff, () => ({ _tag: "disabled" }) as const);
    const signedIn = snapshot.status === "authenticated";
    const actor: StaffMember | null = staff._tag === "unlocked" ? staff.actor : null;
    const canManageShop = permits(staff, "manageShop");
    const identity: Identity = actor
      ? {
          name: actor.name,
          detail: staffRoleLabel(actor.role),
          face: { _tag: "Initials", text: initials(actor.name) },
        }
      : signedIn
        ? {
            name: snapshot.user.name,
            detail: snapshot.user.email,
            face: {
              _tag: "Initials",
              image: snapshot.user.image,
              text: initials(snapshot.user.name),
            },
          }
        : {
            name: "This device",
            detail: "No account",
            face: { _tag: "Glyph", icon: ComputerIcon },
          };
    const sync = syncIssueOf(h.reads.status, h.queries.activity);
    const dismissed = sync.status._tag === "rejected" && h.reads.acknowledged.includes(sync.key);
    const issue = dismissed ? null : sync.issue;
    const detail =
      actor === null && workspace._tag === "Local"
        ? h.span
            .attr("role", "status")
            .class("truncate text-xs", issue?.tone ?? "text-muted-foreground")
            .children(issue ? sync.label : "Saved on this device")
        : h.span.class("truncate text-xs text-muted-foreground").children(identity.detail);
    const themeItems = THEME_OPTIONS.map((option) => ({
      label: option.label,
      value: option.value,
      checked: option.value === h.reads.theme.preference,
    }));
    const items = [
      ...(actor ? [{ label: "Lock", value: "lock" }] : []),
      ...(canManageShop
        ? [
            signedIn
              ? { label: "Account settings", value: "account-settings" }
              : { label: "Sign in to sync", value: "sign-in" },
          ]
        : []),
      ...themeItems,
      ...(signedIn && canManageShop
        ? [{ label: "Log out", value: "sign-out", disabled: isMoving(h.reads.publish) }]
        : []),
    ];
    return SidebarMenu(h).children(
      SidebarMenuItem(h).children(
        Menu(h, {
          key: "account",
          props: { open: model.open, items, align: "start", side: "top" },
          onEmit: {
            RequestedOpen: () => NavUserMessage.RequestedOpenAccountMenu(),
            RequestedClose: () => NavUserMessage.RequestedCloseAccountMenu(),
            Picked: ({ value }) => NavUserMessage.PickedAccountItem({ value }),
            Highlighted: noop,
            RequestedQuery: noop,
            Settled: noop,
          },
          view: (menu) =>
            h.div.children(
              menu
                .trigger({
                  element: SidebarMenuButton(h, {}).attr("aria-label", "Account menu"),
                })
                .children(avatar(h, identity.face, "size-5"), h.span.children(identity.name)),
              MenuPopup(h, menu, {
                children: [
                  MenuGroup(h, menu, { group: "identity" }).children(
                    MenuGroupLabel(h, menu, { group: "identity" }).children(
                      h.span
                        .class("flex w-full items-center gap-2")
                        .children(
                          avatar(h, identity.face, "size-8"),
                          h.span
                            .class("grid min-w-0 flex-1 text-left leading-tight")
                            .children(
                              h.span.class("truncate text-sm font-medium").children(identity.name),
                              detail,
                            ),
                        ),
                    ),
                  ),
                  ...(actor === null
                    ? []
                    : [
                        MenuSeparator(h, menu),
                        MenuGroup(h, menu, { group: "lock" }).children(
                          MenuItem(h, menu, { value: "lock" })
                            .attr("aria-keyshortcuts", "Control+L")
                            .children(
                              Icon(h, LockIcon).attr("aria-hidden", "true"),
                              "Lock",
                              MenuShortcut(h).children("Ctrl+L"),
                            ),
                        ),
                      ]),
                  ...(canManageShop
                    ? [
                        MenuSeparator(h, menu),
                        MenuGroup(h, menu, { group: "account" }).children(
                          signedIn
                            ? MenuLinkItem(h, menu, {
                                href: AppRoute.print(
                                  AppRoute.SettingsSection({ params: { section: "account" } }),
                                ),
                                value: "account-settings",
                              }).children(
                                Icon(h, SettingsIcon).attr("aria-hidden", "true"),
                                "Account settings",
                              )
                            : MenuLinkItem(h, menu, {
                                href: AppRoute.print(AppRoute.SignIn()),
                                value: "sign-in",
                              }).children(
                                Icon(h, Login01Icon).attr("aria-hidden", "true"),
                                "Sign in to sync",
                              ),
                        ),
                      ]
                    : []),
                  MenuSeparator(h, menu),
                  MenuGroup(h, menu, { group: "theme" }).children(
                    MenuGroupLabel(h, menu, { group: "theme" }).children("Theme"),
                    MenuRadioGroup(h, menu).children(
                      THEME_OPTIONS.map((option) =>
                        MenuRadioItem(h, menu, {
                          children: [
                            h.span
                              .class("flex min-w-0 items-center gap-2")
                              .children(
                                Icon(h, option.icon).attr("aria-hidden", "true"),
                                option.label,
                              ),
                          ],
                          value: option.value,
                        }),
                      ),
                    ),
                  ),
                  ...(signedIn && canManageShop
                    ? [
                        MenuSeparator(h, menu),
                        MenuGroup(h, menu, { group: "session" }).children(
                          MenuItem(h, menu, { value: "sign-out", variant: "destructive" }).children(
                            Icon(h, LogoutIcon).attr("aria-hidden", "true"),
                            "Log out",
                          ),
                        ),
                      ]
                    : []),
                ],
              }),
            ),
        }),
      ),
    );
  },
});

export const NavUser = NavUserNoDeps.pipe(Component.provide([SignOut.layer, SyncActivity.layer]));
