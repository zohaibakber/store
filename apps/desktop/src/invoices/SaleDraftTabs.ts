import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Cancel01Icon, PauseIcon } from "@hugeicons/core-free-icons";
import type { InvoiceId } from "@store/contracts";

import { Icon } from "@/components/Icon";
import { PageHeading, PageToolbar } from "@/components/PageLayout";
import { newSaleShortcut } from "@/host/new-sale-shortcut";
import { MAX_SALE_DRAFTS } from "@/lib/sale-drafts";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/Button";
import { Kbd } from "@/ui/Kbd";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";
import { SALE_DRAFT_LIMIT_MESSAGE } from "@/workspace/SaleDraftsProvider";

export interface SaleDraftTab {
  readonly id: InvoiceId;
  readonly label: string;
  readonly lineCount: number;
  readonly total: number;
}

const DraftButton = <M>(
  h: Html.H<M>,
  options: {
    readonly active: boolean;
    readonly hintId: string;
    readonly index: number;
    readonly onActivate: M;
    readonly onDiscard: M;
    readonly tab: SaleDraftTab;
  },
) => {
  const { active, hintId, index, onActivate, onDiscard, tab } = options;
  return h.span
    .key(tab.id)
    .class("relative inline-flex shrink-0")
    .attr("data-sale-draft", tab.id)
    .attr("data-active", active ? "" : undefined)
    .children(
      Button(h, { size: "sm", variant: active ? "default" : "secondary" })
        .attr("aria-describedby", hintId)
        .attr("aria-keyshortcuts", index < MAX_SALE_DRAFTS ? `Alt+${index + 1}` : undefined)
        .attr("aria-pressed", active ? "true" : "false")
        .on("click", onActivate)
        .on("keydown", (event) => (event.key === "Delete" ? onDiscard : undefined), {
          preventDefault: true,
        })
        .children(
          h.span.class("max-w-32 truncate").children(tab.label),
          h.span.attr("aria-hidden", "true").class("w-3.5 shrink-0"),
        ),
      h.button
        .attr("type", "button")
        .attr("aria-label", `Discard ${tab.label}`)
        .attr("tabindex", "-1")
        .class(
          "absolute end-1.25 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md opacity-64 outline-none hover:opacity-100 focus-visible:opacity-100",
          active ? "text-primary-foreground" : "text-secondary-foreground",
        )
        .on("click", onDiscard)
        .children(Icon(h, Cancel01Icon).attr("aria-hidden", "true").attr("class", "size-3.5")),
    );
};

const HoldSaleButton = <M>(
  h: Html.H<M>,
  options: { readonly enabled: boolean; readonly started: boolean; readonly onHold: M },
) => {
  const { enabled, onHold, started } = options;
  return Tooltip(h, {
    key: "hold-sale",
    props: {},
    view: (tooltip) =>
      h.span.class("contents").children(
        tooltip
          .trigger(
            Button(h, { size: "sm", variant: "outline" })
              .class("aria-disabled:opacity-64")
              .attr("aria-keyshortcuts", newSaleShortcut.ariaKeyShortcuts)
              .attr("aria-disabled", enabled ? undefined : "true")
              .on("click", enabled ? onHold : () => undefined),
          )
          .children(Icon(h, PauseIcon).attr("aria-hidden", "true"), "Hold sale"),
        TooltipPopup(h, tooltip, {
          children: [
            enabled
              ? h.span
                  .class("inline-flex items-center gap-2")
                  .children(
                    "Keep this sale open and start another",
                    Kbd(h).children(newSaleShortcut.label),
                  )
              : started
                ? SALE_DRAFT_LIMIT_MESSAGE
                : "Add a product to this sale before holding it.",
          ],
        }),
      ),
  });
};

export const SaleDraftTabs = <M, const P extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly tabs: ReadonlyArray<SaleDraftTab>;
    readonly activeId: InvoiceId;
    readonly started: boolean;
    readonly canOpenDraft: boolean;
    readonly parked: P | false;
    readonly onActivate: (id: InvoiceId) => M;
    readonly onDiscard: (id: InvoiceId) => M;
    readonly onHold: M;
  },
) => {
  const { activeId, canOpenDraft, onActivate, onDiscard, onHold, parked, started, tabs } = options;
  const several = tabs.length > 1;
  const fresh = !several && !started;
  const hintId = "sale-draft-hint";
  return PageToolbar(h)
    .class("justify-between")
    .children(
      fresh
        ? PageHeading(h).children("New sale")
        : h.div
            .attr("role", "group")
            .attr("aria-label", "Open sales")
            .class("flex min-w-0 scrollbar-none items-center gap-1.5 overflow-x-auto")
            .children(
              tabs.map((tab, index) =>
                DraftButton(h, {
                  active: tab.id === activeId,
                  hintId,
                  index,
                  onActivate: onActivate(tab.id),
                  onDiscard: onDiscard(tab.id),
                  tab,
                }),
              ),
              h.span
                .attr("id", hintId)
                .class("sr-only")
                .children("Press Delete to discard this sale."),
            ),
      h.div
        .class(cn("flex shrink-0 items-center gap-2"))
        .children(parked, HoldSaleButton(h, { enabled: started && canOpenDraft, onHold, started })),
    );
};
