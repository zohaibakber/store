import type { Html } from "@effect/ui/html";

import { breadcrumbsOf } from "@/domain/RouteMeta";
import { AppRoute } from "@/routes";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/ui/Breadcrumb";

export const SiteBreadcrumbs = <M>(h: Html.H<M>, route: AppRoute) => {
  const crumbs = breadcrumbsOf(route);
  const last = crumbs.length - 1;
  return Breadcrumb(h)
    .class("min-w-0 overflow-hidden")
    .children(
      BreadcrumbList(h)
        .class("flex-nowrap")
        .children(
          crumbs.flatMap((crumb, index) => {
            const isCurrent = index === last;
            const isDistant = index < crumbs.length - 2;
            return [
              index > 0 &&
                BreadcrumbSeparator(h)
                  .key(`${crumb.label}-separator`)
                  .class("shrink-0", index < last && "max-lg:hidden"),
              BreadcrumbItem(h)
                .key(crumb.label)
                .class(
                  "min-w-0",
                  isCurrent ? "shrink" : "max-w-40 shrink-[2]",
                  isDistant && "max-lg:hidden",
                )
                .children(
                  isCurrent
                    ? BreadcrumbPage(h).class("min-w-0 truncate").children(crumb.label)
                    : BreadcrumbLink(h)
                        .attr("href", AppRoute.print(crumb.route))
                        .class("min-w-0 truncate")
                        .children(crumb.label),
                ),
            ];
          }),
        ),
    );
};
