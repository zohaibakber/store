import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { RouteBlockIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { PageLayout } from "@/components/PageLayout";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";

export const DetailNotFound = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: { readonly title: string; readonly children?: C },
) =>
  PageLayout(h, { width: "narrow" }).children(
    Empty(h).children(
      EmptyHeader(h).children(
        EmptyMedia(h, { variant: "icon" }).children(
          Icon(h, RouteBlockIcon).attr("aria-hidden", "true"),
        ),
        EmptyTitle(h).children(options.title),
        EmptyDescription(h).children("It may have been deleted, or the link is out of date."),
      ),
      options.children !== undefined && EmptyContent(h).children(options.children),
    ),
  );
