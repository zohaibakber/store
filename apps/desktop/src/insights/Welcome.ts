import type { Html } from "@effect/ui/html";
import { Add01Icon, Login01Icon, PackageIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import type { Workspace } from "@/host-access";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";

const savedWhere = (workspace: Workspace): string => {
  switch (workspace._tag) {
    case "None":
      return "";
    case "Local":
      return "Everything you add is saved on this device.";
    case "Organization":
      return `Everything you add syncs to ${workspace.organization.name}.`;
  }
};

export const Welcome = <M>(
  h: Html.H<M>,
  options: { readonly workspace: Workspace; readonly signedIn: boolean },
) =>
  Empty(h).children(
    EmptyHeader(h).children(
      EmptyMedia(h, { variant: "icon" }).children(Icon(h, PackageIcon).attr("aria-hidden", "true")),
      EmptyTitle(h).children("Add your first product"),
      EmptyDescription(h).children(
        `Enter products one at a time. ${savedWhere(options.workspace)}`,
      ),
    ),
    EmptyContent(h).children(
      h.div.class("flex flex-wrap items-center justify-center gap-2").children(
        Button(h, {
          element: h.a.attr("href", AppRoute.print(AppRoute.NewProduct())),
          size: "sm",
        }).children(Icon(h, Add01Icon).attr("aria-hidden", "true"), "Add a product"),
      ),
      options.signedIn
        ? null
        : h.div.class("flex flex-col items-center gap-1").children(
            h.p
              .class("text-xs text-muted-foreground")
              .children("Already keep your stock in Tabaaq on another device?"),
            Button(h, {
              element: h.a.attr("href", AppRoute.print(AppRoute.SignIn())),
              size: "sm",
              variant: "ghost",
            }).children(Icon(h, Login01Icon).attr("aria-hidden", "true"), "Sign in"),
          ),
    ),
  );
