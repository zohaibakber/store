import type { Html } from "@effect/ui/html";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import type { StaffRole } from "@store/contracts";

import { Icon } from "@/components/Icon";
import { landingPath } from "@/components/staff/access";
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

export const RouteForbidden = <M>(h: Html.H<M>, role: StaffRole | null) => {
  const landing = role === null ? "/" : landingPath(role);
  return Empty(h)
    .attr("data-testid", "staff-forbidden")
    .class("min-h-[calc(100svh-4rem)]")
    .children(
      EmptyHeader(h).children(
        EmptyMedia(h, { variant: "icon" }).children(
          Icon(h, SquareLock02Icon).attr("aria-hidden", "true"),
        ),
        EmptyTitle(h).children("Your role does not allow this"),
        EmptyDescription(h).children("Ask the owner or a manager."),
      ),
      EmptyContent(h).children(
        Button(h, {
          element: h.a.attr(
            "href",
            AppRoute.print(landing === "/" ? AppRoute.Home() : AppRoute.NewInvoice()),
          ),
          size: "sm",
        }).children(landing === "/" ? "Return home" : "Go to New Sale"),
      ),
    );
};
