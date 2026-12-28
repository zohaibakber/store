import type { StockStatus } from "@store/contracts";
import type { Html } from "effect/ui/html";

import { STATUS_META, type Tone } from "@/insights/presentation";
import { Badge } from "@/ui/Badge";

const DOT = {
  error: "bg-destructive",
  warning: "bg-warning",
  info: "bg-info",
  success: "bg-success",
  neutral: "bg-muted-foreground/64",
} satisfies Record<Tone, string>;

const ToneDot = <M>(h: Html.H<M>, tone: Tone) =>
  h.span.attr("aria-hidden", "true").class(`size-1.5 shrink-0 rounded-full ${DOT[tone]}`);

export const StatusDot = <M>(h: Html.H<M>, status: StockStatus) =>
  ToneDot(h, STATUS_META[status].tone);

interface ToneMeta {
  readonly hint: string;
  readonly label: string;
  readonly tone: Tone;
}

/** A status next to a title. */
export const ToneBadge = <M>(h: Html.H<M>, meta: ToneMeta) =>
  Badge(h).attr("title", meta.hint).children(ToneDot(h, meta.tone), meta.label);

export const StatusBadge = <M>(h: Html.H<M>, status: StockStatus) =>
  ToneBadge(h, STATUS_META[status]);

/** A status inside a table row or a list: a dot and plain text, so columns stay quiet. */
export const ToneLabel = <M>(h: Html.H<M>, meta: ToneMeta) =>
  h.span
    .class("inline-flex items-center gap-2")
    .attr("title", meta.hint)
    .children(ToneDot(h, meta.tone), meta.label);

export const StatusLabel = <M>(h: Html.H<M>, status: StockStatus) =>
  ToneLabel(h, STATUS_META[status]);
