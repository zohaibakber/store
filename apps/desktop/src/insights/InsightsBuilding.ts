import type { Html } from "@effect/ui/html";
import { ChartLineData02Icon } from "@hugeicons/core-free-icons";
import type { AnalyticsStatus } from "@store/contracts";

import { Icon } from "@/components/Icon";
import { progressPercent } from "@/components/insights/presentation";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";
import { Progress } from "@/ui/Progress";

export const InsightsBuilding = <M>(h: Html.H<M>, status: AnalyticsStatus) => {
  const { progress, failure } = status;
  const value = progressPercent(progress);
  return Empty(h).children(
    EmptyHeader(h).children(
      EmptyMedia(h, { variant: "icon" }).children(
        Icon(h, ChartLineData02Icon).attr("aria-hidden", "true"),
      ),
      EmptyTitle(h).children(failure === null ? "Building your insights" : "Insights unavailable"),
      EmptyDescription(h).children(
        failure === null
          ? "Sales, stock and reorder plans are calculated in the background across your whole catalog. This page fills in as soon as the first pass finishes."
          : failure,
      ),
    ),
    failure === null && value !== null
      ? Progress(h, {
          element: h.div.attr("aria-label", "Insights progress").class("max-w-xs"),
          props: { value },
        })
      : null,
  );
};
