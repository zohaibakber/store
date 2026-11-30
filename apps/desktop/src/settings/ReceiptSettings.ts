import { UiSchema, type View } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { FormField } from "@/components/FormField";
import { FrameCard } from "@/components/FrameCard";
import { SAMPLE_RECEIPT } from "@/components/receipts/receipt";
import { SegmentedRadio, type SegmentedOption } from "@/components/SegmentedRadio";
import {
  RECEIPT_TEXT_LIMITS,
  receiptStoreName,
  ReceiptFormat,
  ReceiptPaper,
  type RollWidth,
} from "@/lib/receipt-format";
import { ReceiptSheet } from "@/receipts/ReceiptSheet";
import { SessionProvider } from "@/session/SessionProvider";
import { Input } from "@/ui/Input";
import { Separator } from "@/ui/Separator";
import { Switch } from "@/ui/Switch";
import { Textarea } from "@/ui/Textarea";
import {
  ReceiptFormatProvider,
  ReceiptFormatProviderMessage,
} from "@/workspace/ReceiptFormatProvider";

const PAPER_OPTIONS: ReadonlyArray<SegmentedOption<ReceiptPaper, readonly [string]>> = [
  { value: "a4", label: ["A4"] },
  { value: "thermal", label: ["Thermal"] },
];

const ROLL_WIDTH_OPTIONS: ReadonlyArray<SegmentedOption<"58" | "80", readonly [string]>> = [
  { value: "80", label: ["80 mm"] },
  { value: "58", label: ["58 mm"] },
];

const ROLL_WIDTH_VALUE = { 58: "58", 80: "80" } as const satisfies Record<RollWidth, string>;

const ROLL_WIDTH_OF = { "58": 58, "80": 80 } as const satisfies Record<string, RollWidth>;

const TextField = Schema.Literals(["storeName", "phone", "address", "registration", "footer"]);

const ReceiptSettingsMessage = UiSchema.TaggedEnum({
  UpdatedText: { name: TextField, value: Schema.String },
  PickedDefaultPaper: { paper: ReceiptPaper },
  PickedRollWidth: { width: Schema.Literals(["58", "80"]) },
  ToggledBatchNumbers: { checked: Schema.Boolean },
  ToggledPrintAfterSale: { checked: Schema.Boolean },
  PickedPreviewPaper: { paper: ReceiptPaper },
});

const change = (changes: Partial<ReceiptFormat>) => (format: ReceiptFormat) => ({
  ...format,
  ...changes,
});

export const ReceiptSettings = Html.component({
  name: "ReceiptSettings",
  model: Schema.Struct({ preview: Schema.NullOr(ReceiptPaper) }),
  message: ReceiptSettingsMessage,
  reads: { format: ReceiptFormatProvider, session: SessionProvider },
  restore: false,
}).make({
  init: () => ({ preview: null }),
  update: ($, message) => {
    const edit = (changes: Partial<ReceiptFormat>) =>
      ReceiptFormatProviderMessage.RequestedReceiptFormat({
        format: change(changes)($.reads.format),
      });
    return ReceiptSettingsMessage.match(message, {
      UpdatedText: ({ name, value }) => $.send(ReceiptFormatProvider, edit({ [name]: value })),
      PickedDefaultPaper: ({ paper }) =>
        $.evolve({ preview: paper }).send(ReceiptFormatProvider, edit({ paper })),
      PickedRollWidth: ({ width }) =>
        $.evolve({ preview: "thermal" }).send(
          ReceiptFormatProvider,
          edit({ rollWidth: ROLL_WIDTH_OF[width] }),
        ),
      ToggledBatchNumbers: ({ checked }) =>
        $.send(ReceiptFormatProvider, edit({ showBatch: checked })),
      ToggledPrintAfterSale: ({ checked }) =>
        $.send(ReceiptFormatProvider, edit({ printAfterSale: checked })),
      PickedPreviewPaper: ({ paper }) => $.evolve({ preview: paper }),
    });
  },
  view: (h, model) => {
    const format = h.reads.format;
    const { snapshot } = h.reads.session;
    const organizationName =
      snapshot.status === "authenticated" ? (snapshot.activeOrganization?.name ?? null) : null;
    const preview = model.preview ?? format.paper;

    const input = (name: "storeName" | "phone", label: string, placeholder: string) =>
      FormField(h, {
        id: `receipt-${name}`,
        label,
        description:
          name === "storeName" && organizationName !== null
            ? "Leave blank to print the organization name."
            : undefined,
        control: [
          Input(h, {
            props: { value: format[name] },
            onUpdate: ({ value }) => ReceiptSettingsMessage.UpdatedText({ name, value }),
            element: h.input.attrs({
              id: `receipt-${name}`,
              maxlength: String(RECEIPT_TEXT_LIMITS[name]),
              placeholder: name === "storeName" ? (organizationName ?? placeholder) : placeholder,
            }),
          }),
        ],
      });

    const area = (
      name: "address" | "registration" | "footer",
      label: string,
      placeholder: string,
    ) =>
      FormField(h, {
        id: `receipt-${name}`,
        label,
        control: [
          Textarea(h, {
            element: h.textarea
              .attrs({
                id: `receipt-${name}`,
                maxlength: String(RECEIPT_TEXT_LIMITS[name]),
                placeholder,
              })
              .value(format[name])
              .on("input", ({ value }) => ReceiptSettingsMessage.UpdatedText({ name, value })),
          }),
        ],
      });

    const choice = <const C extends View.Children<typeof ReceiptSettingsMessage.Type, never>>(
      title: string,
      description: string,
      control: C,
    ) =>
      h.div
        .class("flex flex-wrap items-center justify-between gap-x-4 gap-y-2")
        .children(
          h.div
            .class("min-w-0")
            .children(
              h.p.class("text-sm font-medium").children(title),
              h.p.class("text-xs text-muted-foreground").children(description),
            ),
          control,
        );

    return FrameCard(h, {
      title: "Receipts",
      description: "Saved on this device",
      children: [
        h.div.class("flex flex-col gap-4").children(
          h.div
            .class("grid gap-4 sm:grid-cols-2")
            .children(
              input("storeName", "Store name", "e.g. Ali's Pharmacy"),
              input("phone", "Phone", "e.g. 042 3571 0000"),
              area("address", "Address", "Shop, street and city"),
              area("registration", "Licence and tax numbers", "e.g. NTN 1234567-8"),
              h.div
                .class("sm:col-span-2")
                .children(area("footer", "Footer note", "e.g. return policy or a thank-you line")),
            ),
          Separator(h),
          choice("Default paper", "What Print uses. The other layout stays in the Print menu.", [
            SegmentedRadio(h, {
              key: "default-paper",
              label: "Default paper",
              options: PAPER_OPTIONS,
              value: format.paper,
              onPick: (paper) => ReceiptSettingsMessage.PickedDefaultPaper({ paper }),
            }),
          ]),
          choice("Thermal roll width", "The roll the thermal printer takes.", [
            SegmentedRadio(h, {
              key: "roll-width",
              label: "Thermal roll width",
              options: ROLL_WIDTH_OPTIONS,
              value: ROLL_WIDTH_VALUE[format.rollWidth],
              onPick: (width) => ReceiptSettingsMessage.PickedRollWidth({ width }),
            }),
          ]),
          choice("Batch numbers", "Print the batch number of every line.", [
            Switch(h, {
              props: { checked: format.showBatch },
              onToggle: ({ checked }) => ReceiptSettingsMessage.ToggledBatchNumbers({ checked }),
              element: h.button.attr("aria-label", "Batch numbers"),
            }),
          ]),
          choice("Print after each sale", "Open the print dialog as soon as a sale is completed.", [
            Switch(h, {
              props: { checked: format.printAfterSale },
              onToggle: ({ checked }) => ReceiptSettingsMessage.ToggledPrintAfterSale({ checked }),
              element: h.button.attr("aria-label", "Print after each sale"),
            }),
          ]),
          Separator(h),
          h.div.class("flex items-center justify-between gap-4").children(
            h.p.class("text-sm font-medium").children("Preview"),
            SegmentedRadio(h, {
              key: "preview-paper",
              label: "Preview paper",
              options: PAPER_OPTIONS,
              value: preview,
              onPick: (paper) => ReceiptSettingsMessage.PickedPreviewPaper({ paper }),
            }),
          ),
          h.div
            .attr("data-paper-preview", "")
            .class("overflow-x-auto rounded-lg bg-muted p-4")
            .children(
              ReceiptSheet(h, {
                format,
                paper: preview,
                receipt: SAMPLE_RECEIPT,
                storeName: receiptStoreName(format, organizationName),
              }).class("mx-auto shadow-sm"),
            ),
        ),
      ],
    });
  },
});
