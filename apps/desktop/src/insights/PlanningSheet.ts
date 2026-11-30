import { UiSchema, type View } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ArrowReloadHorizontalIcon, Settings02Icon } from "@hugeicons/core-free-icons";
import { StockPolicy } from "@store/contracts";
import { DEFAULT_STOCK_POLICY } from "@store/services/insights";
import * as Schema from "effect/Schema";

import { NumberControl } from "@/components/ControlGroup";
import { FrameCard } from "@/components/FrameCard";
import { Icon } from "@/components/Icon";
import { SegmentedRadio } from "@/components/SegmentedRadio";
import { Button } from "@/ui/Button";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/ui/Sheet";
import { Toast, ToastProvider } from "@/ui/Toast";
import { StockPolicyProvider, StockPolicyProviderMessage } from "@/workspace/StockPolicyProvider";

const WholeKey = Schema.Literals([
  "leadDays",
  "coverDays",
  "minimumUnits",
  "expiryWarningDays",
  "deadStockDays",
  "overstockDays",
]);
type WholeKey = typeof WholeKey.Type;

interface WholeField {
  readonly key: WholeKey;
  readonly label: string;
  readonly description: string;
  readonly unit: string;
  readonly min: number;
  readonly max: number;
  readonly group: "reorder" | "alerts";
}

const WHOLE_FIELDS: ReadonlyArray<WholeField> = [
  {
    key: "leadDays",
    label: "Supplier lead time",
    description: "Days between placing an order and stock on the shelf.",
    unit: "days",
    min: 0,
    max: 90,
    group: "reorder",
  },
  {
    key: "coverDays",
    label: "Order cover",
    description: "How long each order should last after it arrives.",
    unit: "days",
    min: 1,
    max: 120,
    group: "reorder",
  },
  {
    key: "minimumUnits",
    label: "Minimum on shelf",
    description: "Reorder below this, unless stock already lasts a full order cycle.",
    unit: "units",
    min: 0,
    max: 10_000,
    group: "reorder",
  },
  {
    key: "expiryWarningDays",
    label: "Expiry warning",
    description: "Flag batches expiring within this window.",
    unit: "days",
    min: 7,
    max: 365,
    group: "alerts",
  },
  {
    key: "deadStockDays",
    label: "Not selling after",
    description: "Stock with no sales this long counts as dead stock.",
    unit: "days",
    min: 14,
    max: 365,
    group: "alerts",
  },
  {
    key: "overstockDays",
    label: "Overstock above",
    description: "More cover than this is capital sitting idle.",
    unit: "days",
    min: 30,
    max: 730,
    group: "alerts",
  },
];

const SERVICE_LEVELS = [
  { value: "0.9", label: "90%" },
  { value: "0.95", label: "95%" },
  { value: "0.975", label: "97.5%" },
  { value: "0.99", label: "99%" },
] as const;

const closestServiceLevel = (level: number): string =>
  SERVICE_LEVELS.reduce((best, option) =>
    Math.abs(Number(option.value) - level) < Math.abs(Number(best.value) - level) ? option : best,
  ).value;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));

const PlanningMessage = UiSchema.TaggedEnum({
  UpdatedWholeField: { key: WholeKey, value: Schema.NullOr(Schema.Number) },
  PickedServiceLevel: { level: Schema.Number },
  ClickedResetPlanning: {},
  SubmittedPlanning: {},
  RequestedClosePlanning: {},
});

export const PlanningSheetEvents = UiSchema.TaggedEnum({ RequestedClose: {} });

const FORM_ID = "planning-form";

export const PlanningButton = <M>(h: Html.H<M>, onClick: M) =>
  Button(h, { size: "sm", variant: "outline" })
    .on("click", onClick)
    .children(Icon(h, Settings02Icon).attr("aria-hidden", "true"), "Planning");

export const PlanningSheet = Html.component({
  name: "PlanningSheet",
  props: Schema.Struct({ policy: StockPolicy }),
  model: Schema.Struct({ draft: StockPolicy }),
  message: PlanningMessage,
  events: PlanningSheetEvents,
}).make({
  init: ($) => ({ draft: $.props.policy }),
  update: ($, message) =>
    PlanningMessage.match(message, {
      UpdatedWholeField: ({ key, value }) =>
        value === null ? $.model : $.evolve({ draft: (draft) => ({ ...draft, [key]: value }) }),
      PickedServiceLevel: ({ level }) =>
        $.evolve({ draft: (draft) => ({ ...draft, serviceLevel: level }) }),
      ClickedResetPlanning: () => $.evolve({ draft: DEFAULT_STOCK_POLICY }),
      SubmittedPlanning: () => {
        const draft = $.model.draft;
        const policy = {
          ...draft,
          ...Object.fromEntries(
            WHOLE_FIELDS.map((entry) => [entry.key, clamp(draft[entry.key], entry.min, entry.max)]),
          ),
        };
        return $.send(
          StockPolicyProvider,
          StockPolicyProviderMessage.RequestedStockPolicy({ policy }),
        )
          .send(
            ToastProvider,
            Toast.success({ id: "planning-saved", title: "Planning settings saved" }),
          )
          .emit(PlanningSheetEvents.RequestedClose());
      },
      RequestedClosePlanning: () => $.emit(PlanningSheetEvents.RequestedClose()),
    }),
  view: (h, model) => {
    const settingRow = <const C extends View.Children<typeof PlanningMessage.Type>>(
      label: string,
      description: string,
      control: C,
    ) =>
      h.div
        .key(label)
        .class("flex items-center justify-between gap-4 px-4 py-3")
        .children(
          h.div
            .class("min-w-0")
            .children(
              h.p.class("text-sm font-medium").children(label),
              h.p.class("text-xs text-muted-foreground").children(description),
            ),
          h.div.class("shrink-0").children(...control),
        );
    const wholeRow = (entry: WholeField) =>
      settingRow(entry.label, entry.description, [
        h.div.class("w-28").children(
          NumberControl(h, {
            key: entry.key,
            addon: entry.unit,
            input: h.input.attrs({ "aria-label": entry.label }).class("text-end"),
            props: {
              value: model.draft[entry.key],
              min: entry.min,
              max: entry.max,
              step: 1,
              format: { maximumFractionDigits: 0 },
            },
            onEmit: (event) =>
              event._tag === "Updated"
                ? PlanningMessage.UpdatedWholeField({ key: entry.key, value: event.value })
                : undefined,
          }),
        ),
      ]);
    return Sheet(h, {
      key: "sheet",
      props: { open: true },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => PlanningMessage.RequestedClosePlanning(),
        Settled: () => undefined,
      },
      view: (sheet) =>
        h.div(
          SheetPopup(h, sheet, {
            class: "sm:max-w-xl",
            showCloseButton: false,
            variant: "inset",
            children: [
              SheetHeader(h).children(
                SheetTitle(h, sheet).children("Planning"),
                SheetDescription(h, sheet).children(
                  "Reorder points, order sizes and alerts use these. Saved on this device.",
                ),
              ),
              h.form
                .attr("id", FORM_ID)
                .class("contents")
                .attr("novalidate", "")
                .on("submit", PlanningMessage.SubmittedPlanning())
                .children(
                  SheetPanel(h).children(
                    h.div.class("grid gap-4").children(
                      FrameCard(h, {
                        flush: true,
                        title: "Reordering",
                        children: [
                          h.div.class("divide-y").children(
                            settingRow(
                              "Service level",
                              "Odds of not running out before a delivery. Best sellers +2, long tail −5.",
                              [
                                SegmentedRadio(h, {
                                  key: "service-level",
                                  label: "Service level",
                                  options: SERVICE_LEVELS.map((option) => ({
                                    ...option,
                                    label: [option.label],
                                  })),
                                  value: closestServiceLevel(model.draft.serviceLevel),
                                  onPick: (value) =>
                                    PlanningMessage.PickedServiceLevel({ level: Number(value) }),
                                }),
                              ],
                            ),
                            ...WHOLE_FIELDS.filter((entry) => entry.group === "reorder").map(
                              wholeRow,
                            ),
                          ),
                        ],
                      }),
                      FrameCard(h, {
                        flush: true,
                        title: "Alerts",
                        children: [
                          h.div
                            .class("divide-y")
                            .children(
                              WHOLE_FIELDS.filter((entry) => entry.group === "alerts").map(
                                wholeRow,
                              ),
                            ),
                        ],
                      }),
                    ),
                  ),
                  SheetFooter(h).children(
                    Button(h, { size: "sm", variant: "ghost" })
                      .on("click", PlanningMessage.RequestedClosePlanning())
                      .children("Cancel"),
                    Button(h, { size: "sm" }).attr("type", "submit").children("Save"),
                  ),
                ),
              Button(h, { size: "icon", variant: "ghost" })
                .attrs({ "aria-label": "Reset to defaults", title: "Reset to defaults" })
                .class("absolute end-2 top-2")
                .on("click", PlanningMessage.ClickedResetPlanning())
                .children(Icon(h, ArrowReloadHorizontalIcon).attr("aria-hidden", "true")),
            ],
          }),
        ),
    });
  },
});
