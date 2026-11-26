import type { Html } from "@effect/ui/html";

import { PageDescription, PageHeader, PageHeading, PageLayout } from "@/components/PageLayout";
import { AppRoute } from "@/routes";

export const Placeholder = <M>(h: Html.H<M>, route: AppRoute) =>
  PageLayout(h).children(
    PageHeader(h).children(
      PageHeading(h).children(route._tag),
      PageDescription(h).children(AppRoute.print(route)),
    ),
  );
