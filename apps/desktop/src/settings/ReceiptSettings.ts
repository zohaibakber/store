import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { FormField } from "@/components/FormField";
import { SegmentedRadio, type SegmentedOption } from "@/components/SegmentedRadio";
import {
  RECEIPT_TEXT_LIMITS,
  receiptStoreName,
  ReceiptFormat,
  ReceiptPaper,
  type RollWidth,
} from "@/lib/receipt-format";
import { SAMPLE_RECEIPT } from "@/receipts/receipt";
import { ReceiptSheet } from "@/receipts/ReceiptSheet";
import { SessionProvider } from "@/session/SessionProvider";
import { SettingRow, SettingRows } from "@/settings/SettingRow";
import { Card } from "@/ui/Card";
import { Input } from "@/ui/Input";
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
        format: { ...$.reads.format, ...changes },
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
        control: ({ control }) => [
          Input(h, {
            props: { value: format[name] },
            onUpdate: ({ value }) => ReceiptSettingsMessage.UpdatedText({ name, value }),
            element: control(
              h.input.attrs({
                maxlength: String(RECEIPT_TEXT_LIMITS[name]),
                placeholder: name === "storeName" ? (organizationName ?? placeholder) : placeholder,
              }),
            ),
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
        control: ({ control }) => [
          Textarea(h, {
            element: control(
              h.textarea
                .attrs({
                  maxlength: String(RECEIPT_TEXT_LIMITS[name]),
                  placeholder,
                })
                .value(format[name])
                .on("input", ({ value }) => ReceiptSettingsMessage.UpdatedText({ name, value })),
            ),
          }),
        ],
      });

    return h.div.class("contents").children(
      Card(h, {
        title: "Receipts",
        description: "Saved on this device",
        children: [
          h.div
            .class("grid grid-cols-2 gap-4")
            .children(
              input("storeName", "Store name", "e.g. Ali's Pharmacy"),
              input("phone", "Phone", "e.g. 042 3571 0000"),
              area("address", "Address", "Shop, street and city"),
              area("registration", "Licence and tax numbers", "e.g. NTN 1234567-8"),
              h.div
                .class("col-span-2")
                .children(area("footer", "Footer note", "e.g. return policy or a thank-you line")),
            ),
        ],
      }),
      Card(h, {
        title: "Printing",
        flush: true,
        children: [
          SettingRows(h, [
            SettingRow(h, {
              title: "Default paper",
              description: "What Print uses. The other layout stays in the Print menu.",
              control: [
                SegmentedRadio(h, {
                  key: "default-paper",
                  label: "Default paper",
                  options: PAPER_OPTIONS,
                  value: format.paper,
                  onPick: (paper) => ReceiptSettingsMessage.PickedDefaultPaper({ paper }),
                }),
              ],
            }),
            SettingRow(h, {
              title: "Thermal roll width",
              description: "The roll the thermal printer takes.",
              control: [
                SegmentedRadio(h, {
                  key: "roll-width",
                  label: "Thermal roll width",
                  options: ROLL_WIDTH_OPTIONS,
                  value: ROLL_WIDTH_VALUE[format.rollWidth],
                  onPick: (width) => ReceiptSettingsMessage.PickedRollWidth({ width }),
                }),
              ],
            }),
            SettingRow(h, {
              title: "Batch numbers",
              description: "Print the batch number of every line.",
              control: [
                Switch(h, {
                  props: { checked: format.showBatch },
                  onToggle: ({ checked }) =>
                    ReceiptSettingsMessage.ToggledBatchNumbers({ checked }),
                  element: h.button.attr("aria-label", "Batch numbers"),
                }),
              ],
            }),
            SettingRow(h, {
              title: "Print after each sale",
              description: "Open the print dialog as soon as a sale is completed.",
              control: [
                Switch(h, {
                  props: { checked: format.printAfterSale },
                  onToggle: ({ checked }) =>
                    ReceiptSettingsMessage.ToggledPrintAfterSale({ checked }),
                  element: h.button.attr("aria-label", "Print after each sale"),
                }),
              ],
            }),
          ]),
        ],
      }),
      Card(h, {
        title: "Preview",
        flush: true,
        action: [
          SegmentedRadio(h, {
            key: "preview-paper",
            label: "Preview paper",
            options: PAPER_OPTIONS,
            value: preview,
            onPick: (paper) => ReceiptSettingsMessage.PickedPreviewPaper({ paper }),
          }),
        ],
        children: [
          h.div
            .attr("data-paper-preview", "")
            .class("overflow-x-auto bg-muted p-4")
            .children(
              ReceiptSheet(h, {
                format,
                paper: preview,
                receipt: SAMPLE_RECEIPT,
                storeName: receiptStoreName(format, organizationName),
              }).class("mx-auto"),
            ),
        ],
      }),
    );
  },
});
