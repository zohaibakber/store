import type { Html } from "@effect/ui/html";
import type { StockStatus } from "@store/contracts";

import { STATUS_META, type Tone } from "@/components/insights/presentation";
import { Badge } from "@/ui/Badge";

const DOT = {
  error: "bg-destructive",
  warning: "bg-warning",
  info: "bg-info",
  success: "bg-success",
  secondary: "bg-muted-foreground/64",
} satisfies Record<Tone, string>;

const ToneDot = <M>(h: Html.H<M>, tone: Tone) =>
  h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${DOT[tone]}`);

export const StatusDot = <M>(h: Html.H<M>, status: StockStatus) =>
  ToneDot(h, STATUS_META[status].tone);

export const ToneBadge = <M>(
  h: Html.H<M>,
  meta: { readonly hint: string; readonly label: string; readonly tone: Tone },
) =>
  Badge(h, { variant: "outline" })
    .attr("title", meta.hint)
    .children(ToneDot(h, meta.tone), meta.label);

export const StatusBadge = <M>(h: Html.H<M>, status: StockStatus) =>
  ToneBadge(h, STATUS_META[status]);

export const StatusLabel = <M>(h: Html.H<M>, status: StockStatus) => {
  const meta = STATUS_META[status];
  return h.span
    .class("inline-flex items-center gap-1.5")
    .attr("title", meta.hint)
    .children(ToneDot(h, meta.tone), meta.label);
};
