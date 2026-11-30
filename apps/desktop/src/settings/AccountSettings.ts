import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Login01Icon, LogoutIcon } from "@hugeicons/core-free-icons";
import { initials } from "@store/services/format";
import * as Schema from "effect/Schema";

import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { SignOut } from "@/shell/NavUser";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { PublishProvider, isMoving } from "@/workspace/PublishProvider";

const AccountSettingsMessage = UiSchema.TaggedEnum({ ClickedLogOut: {} });

export const AccountSettingsNoDeps = Html.component({
  name: "AccountSettings",
  model: Schema.Null,
  message: AccountSettingsMessage,
  reads: { publish: PublishProvider, session: SessionProvider },
  restore: false,
}).make({
  init: () => null,
  update: ($, message) =>
    AccountSettingsMessage.match(message, { ClickedLogOut: () => $.run(SignOut.make()) }),
  view: (h) => {
    const { snapshot } = h.reads.session;
    if (snapshot.status !== "authenticated") {
      return FrameCard(h, {
        title: "Account",
        children: [
          h.div.class("flex items-center gap-4").children(
            h.div
              .class("min-w-0 flex-1")
              .children(
                h.p.class("text-sm font-medium").children("This device"),
                h.p
                  .class("text-xs text-muted-foreground")
                  .children(
                    "Products, stock and sales are saved on this device only. Sign in to sync them across devices.",
                  ),
              ),
            Button(h, {
              element: h.a.attr("href", AppRoute.print(AppRoute.SignIn())),
              size: "sm",
            })
              .class("shrink-0")
              .children(Icon(h, Login01Icon).attr("aria-hidden", "true"), "Sign in to sync"),
          ),
        ],
      });
    }
    const { user } = snapshot;
    return FrameCard(h, {
      title: "Account",
      children: [
        h.div.class("flex items-center gap-3").children(
          h.span.class("shrink-0 [&_[data-slot=avatar]]:size-9").children(
            Avatar(h, {
              key: user.id,
              alt: user.name,
              props: user.image === null || user.image === undefined ? {} : { src: user.image },
              fallback: [initials(user.name)],
            }),
          ),
          h.div
            .class("min-w-0 flex-1")
            .children(
              h.p.class("truncate text-sm font-medium").children(user.name),
              h.p.class("truncate text-xs text-muted-foreground").children(user.email),
            ),
          Button(h, { size: "sm", variant: "destructive-outline" })
            .disabled(isMoving(h.reads.publish))
            .attr("title", "Local data stays on this device until another account signs in.")
            .class("shrink-0")
            .on("click", AccountSettingsMessage.ClickedLogOut())
            .children(Icon(h, LogoutIcon).attr("aria-hidden", "true"), "Log out"),
        ),
      ],
    });
  },
});

export const AccountSettings = AccountSettingsNoDeps.pipe(Component.provide(SignOut.layer));
