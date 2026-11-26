import type { Html } from "@effect/ui/html";

import type { PublishProgress } from "@/host/workspace-publish";
import { formatNumber } from "@/lib/format";
import { Progress } from "@/ui/Progress";

const percentOf = (progress: PublishProgress | null) =>
  progress === null || progress.total === 0
    ? null
    : Math.min(100, Math.round((progress.sent / progress.total) * 100));

const stepOf = (progress: PublishProgress | null) => {
  if (progress === null) return "Reading this device’s data";
  if (progress.sent >= progress.total) return "Finishing up";
  return `${formatNumber(progress.sent)} of ${formatNumber(progress.total)} records sent`;
};

export const PublishProgressBar = <M>(h: Html.H<M>, progress: PublishProgress | null) =>
  h.div.class("flex max-w-xs flex-col gap-1.5").children(
    Progress(h, {
      element: h.div.attr("aria-label", "Moving this device’s data"),
      key: "publish-progress",
      props: { value: percentOf(progress) },
    }),
    h.p.class("text-xs text-muted-foreground tabular-nums").children(stepOf(progress)),
  );
