import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import {
  ArrowDown01Icon,
  Invoice01Icon,
  Pdf01Icon,
  PrinterIcon,
  ReceiptTextIcon,
  Settings01Icon,
} from "@hugeicons/core-free-icons";
import { InvoiceId } from "@store/contracts";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { ShortcutButton } from "@/components/ShortcutButton";
import type { ReceiptPaper } from "@/lib/receipt-format";
import { PrintReceipt, ReceiptOutput } from "@/receipts/PrintReceipt";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import { Group, GroupSeparator } from "@/ui/Group";
import { Menu, MenuGroup, MenuItem, MenuLinkItem, MenuPopup, MenuSeparator } from "@/ui/Menu";
import { ReceiptFormatProvider } from "@/workspace/ReceiptFormatProvider";

const PRINT_HINT = {
  a4: "Print the A4 invoice",
  thermal: "Print the thermal receipt",
} as const satisfies Record<ReceiptPaper, string>;

const PrintJob = Schema.Struct({
  paper: Schema.Literals(["a4", "thermal"]),
  output: ReceiptOutput,
});

const PrintReceiptActionMessage = UiSchema.TaggedEnum({
  PressedPrintKey: {},
  ClickedPrint: {},
  RequestedOpenPrintMenu: {},
  RequestedClosePrintMenu: {},
  PickedPrintMenuItem: { value: Schema.String },
  FinishedPrintReceipt: {},
});

const noop = () => undefined;

const MENU_JOBS = {
  a4: { paper: "a4", output: "printer" },
  thermal: { paper: "thermal", output: "printer" },
  pdf: { paper: "a4", output: "pdf" },
} as const;

const isMenuJob = (value: string): value is keyof typeof MENU_JOBS =>
  Object.hasOwn(MENU_JOBS, value);

export const PrintReceiptAction = Html.component({
  name: "PrintReceiptAction",
  props: Schema.Struct({ invoiceId: InvoiceId }),
  model: Schema.Struct({ menuOpen: Schema.Boolean, job: Schema.NullOr(PrintJob) }),
  message: PrintReceiptActionMessage,
  reads: { format: ReceiptFormatProvider },
  restore: false,
}).make({
  init: () => ({ menuOpen: false, job: null }),
  update: ($, message) => {
    const start = (job: typeof PrintJob.Type) =>
      $.model.job === null ? $.evolve({ menuOpen: false, job }) : $.model;
    const printer = () => start({ paper: $.reads.format.paper, output: "printer" });
    return PrintReceiptActionMessage.match(message, {
      PressedPrintKey: printer,
      ClickedPrint: printer,
      RequestedOpenPrintMenu: () => $.evolve({ menuOpen: true }),
      RequestedClosePrintMenu: () => $.evolve({ menuOpen: false }),
      PickedPrintMenuItem: ({ value }) =>
        isMenuJob(value) ? start(MENU_JOBS[value]) : $.evolve({ menuOpen: false }),
      FinishedPrintReceipt: () => $.evolve({ job: null }),
    });
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.shortcuts(
      model.menuOpen ? [] : [{ key: "p", message: PrintReceiptActionMessage.PressedPrintKey() }],
    ),
  ],
  view: (h, model) => {
    const printing = model.job !== null;
    const { paper } = h.reads.format;
    return h.div.class("flex items-center gap-2").children(
      Group(h).children(
        ShortcutButton(h, {
          key: "print",
          label: PRINT_HINT[paper],
          shortcut: "P",
          variant: "outline",
          onClick: PrintReceiptActionMessage.ClickedPrint(),
          children: [Icon(h, PrinterIcon).attr("aria-hidden", "true"), "Print"],
        }),
        GroupSeparator(h),
        Menu(h, {
          key: "print-menu",
          props: {
            open: model.menuOpen,
            align: "end",
            items: [
              { label: "A4 invoice", value: "a4" },
              { label: "Thermal receipt", value: "thermal" },
              { label: "Save as PDF", value: "pdf" },
              { label: "Receipt settings", value: "settings" },
            ],
          },
          onEmit: {
            RequestedOpen: () => PrintReceiptActionMessage.RequestedOpenPrintMenu(),
            RequestedClose: () => PrintReceiptActionMessage.RequestedClosePrintMenu(),
            Picked: ({ value }) => PrintReceiptActionMessage.PickedPrintMenuItem({ value }),
            Highlighted: noop,
            RequestedQuery: noop,
            Settled: noop,
          },
          view: (menu) =>
            h.div.children(
              menu
                .trigger({
                  element: Button(h, { size: "icon-sm", variant: "outline" })
                    .attr("aria-label", "More ways to print")
                    .disabled(printing),
                })
                .children(Icon(h, ArrowDown01Icon).attr("aria-hidden", "true")),
              MenuPopup(h, menu, {
                children: [
                  MenuGroup(h, menu, { group: "print" }).children(
                    MenuItem(h, menu, { value: "a4" }).children(
                      Icon(h, Invoice01Icon).attr("aria-hidden", "true"),
                      "A4 invoice",
                    ),
                    MenuItem(h, menu, { value: "thermal" }).children(
                      Icon(h, ReceiptTextIcon).attr("aria-hidden", "true"),
                      "Thermal receipt",
                    ),
                    MenuItem(h, menu, { value: "pdf" }).children(
                      Icon(h, Pdf01Icon).attr("aria-hidden", "true"),
                      "Save as PDF",
                    ),
                  ),
                  MenuSeparator(h, menu),
                  MenuLinkItem(h, menu, {
                    href: AppRoute.print(
                      AppRoute.SettingsSection({ params: { section: "receipts" } }),
                    ),
                    value: "settings",
                  }).children(
                    Icon(h, Settings01Icon).attr("aria-hidden", "true"),
                    "Receipt settings",
                  ),
                ],
              }),
            ),
        }),
      ),
      model.job !== null &&
        PrintReceipt(h, {
          props: { invoiceId: h.props.invoiceId, ...model.job },
          onEmit: { Finished: () => PrintReceiptActionMessage.FinishedPrintReceipt() },
        }),
    );
  },
});
