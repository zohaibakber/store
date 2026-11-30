import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { UserMultipleIcon } from "@hugeicons/core-free-icons";
import { InvoiceId, StaffMember } from "@store/contracts";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { formatCount } from "@/lib/format";
import { saleDraftLabel } from "@/lib/sale-drafts";
import { Button } from "@/ui/Button";
import { Popover, PopoverPopup } from "@/ui/Popover";
import {
  type ParkedSaleDrafts,
  SaleDraftsProvider,
  SaleDraftsProviderMessage,
} from "@/workspace/SaleDraftsProvider";

const ParkedElsewhereMessage = UiSchema.TaggedEnum({
  RequestedOpenParkedSales: {},
  RequestedCloseParkedSales: {},
  ClickedTakeOver: { from: StaffMember, id: InvoiceId },
});

const summary = (parked: ReadonlyArray<ParkedSaleDrafts>) => {
  const [only] = parked;
  const sales = formatCount(
    parked.reduce((count, held) => count + held.drafts.length, 0),
    "sale",
  );
  return parked.length === 1 && only ? `${only.member.name}: ${sales}` : `Other staff: ${sales}`;
};

export const ParkedElsewhere = Html.component({
  name: "ParkedElsewhere",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: ParkedElsewhereMessage,
  reads: { drafts: SaleDraftsProvider },
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    ParkedElsewhereMessage.match(message, {
      RequestedOpenParkedSales: () => $.evolve({ open: true }),
      RequestedCloseParkedSales: () => $.evolve({ open: false }),
      ClickedTakeOver: ({ from, id }) =>
        $.evolve({ open: false }).send(
          SaleDraftsProvider,
          SaleDraftsProviderMessage.RequestedTakeOverSaleDraft({ from, id }),
        ),
    }),
  view: (h, model) => {
    const { parked, taking } = h.reads.drafts;
    return Popover(h, {
      key: "parked",
      props: { open: model.open, align: "end" },
      onEmit: {
        RequestedOpen: () => ParkedElsewhereMessage.RequestedOpenParkedSales(),
        RequestedClose: () => ParkedElsewhereMessage.RequestedCloseParkedSales(),
        Settled: () => undefined,
      },
      view: (popover) =>
        h.div(
          popover
            .trigger({ element: Button(h, { size: "sm", variant: "outline" }) })
            .children(
              Icon(h, UserMultipleIcon).attr("aria-hidden", "true"),
              h.span.class("max-w-48 truncate").children(summary(parked)),
            ),
          PopoverPopup(h, popover, {
            children: [
              h.div.class("flex w-80 flex-col gap-4").children(
                parked.map(({ drafts, member }) =>
                  h.section
                    .key(member.id)
                    .class("flex flex-col gap-2")
                    .children(
                      h.h3.class("truncate text-xs text-muted-foreground").children(member.name),
                      h.ul.class("flex flex-col gap-2").children(
                        drafts.map((draft) =>
                          h.li
                            .key(draft.id)
                            .class("flex items-center justify-between gap-3")
                            .children(
                              h.span
                                .class("flex min-w-0 flex-col")
                                .children(
                                  h.span.class("truncate text-sm").children(saleDraftLabel(draft)),
                                  h.span
                                    .class("text-xs text-muted-foreground")
                                    .children(formatCount(draft.lines.length, "line")),
                                ),
                              Button(h, { size: "sm", variant: "outline" })
                                .disabled(taking !== null)
                                .on(
                                  "click",
                                  ParkedElsewhereMessage.ClickedTakeOver({
                                    from: member,
                                    id: draft.id,
                                  }),
                                )
                                .children("Take over"),
                            ),
                        ),
                      ),
                    ),
                ),
              ),
            ],
          }),
        ),
    });
  },
});
