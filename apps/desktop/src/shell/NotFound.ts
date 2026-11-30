import type { Html } from "@effect/ui/html";
import { Home01Icon, RouteBlockIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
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

export const NotFound = <M>(h: Html.H<M>) =>
  Empty(h)
    .class("min-h-[calc(100svh-4rem)]")
    .children(
      EmptyHeader(h).children(
        EmptyMedia(h, { variant: "icon" }).children(
          Icon(h, RouteBlockIcon).attr("aria-hidden", "true"),
        ),
        EmptyTitle(h).children("Page not found"),
        EmptyDescription(h).children("No page at this address."),
      ),
      EmptyContent(h).children(
        Button(h, {
          element: h.a.attr("href", AppRoute.print(AppRoute.Home())),
          size: "sm",
        }).children(Icon(h, Home01Icon).attr("aria-hidden", "true"), "Return home"),
      ),
    );
