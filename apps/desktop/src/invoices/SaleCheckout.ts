import { Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { MAX_CATALOG_NAME_LENGTH } from "@store/contracts";
import { formatPrice } from "@store/services/format";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { FormField } from "@/components/FormField";
import { FrameCard } from "@/components/FrameCard";
import { EMPTY, formatCount } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { InputGroup, InputGroupAddon, InputGroupText } from "@/ui/InputGroup";
import { Kbd, KbdGroup } from "@/ui/Kbd";
import { NumberField } from "@/ui/NumberField";
import { Separator } from "@/ui/Separator";

export interface SaleTotals {
  readonly lineCount: number;
  readonly unitCount: number;
  readonly subtotal: number;
  readonly discountTotal: number;
  readonly total: number;
}

export const WatchSummaryEnd = Mount.makeStream(
  "WatchSummaryEnd",
  { args: {} },
  (node: HTMLElement) =>
    Stream.callback<boolean>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const observer = new IntersectionObserver(([entry]) => {
            if (entry) Queue.offerUnsafe(queue, entry.isIntersecting);
          });
          observer.observe(node);
          return observer;
        }),
        (observer) => Effect.sync(() => observer.disconnect()),
      ),
    ),
);

const SummaryRow = <M>(h: Html.H<M>, label: string, value: string) =>
  h.div
    .class("flex items-baseline justify-between gap-4")
    .children(
      h.dt.class("text-muted-foreground").children(label),
      h.dd.class("tabular-nums").children(value),
    );

const CompleteSaleButton = <M>(
  h: Html.H<M>,
  options: { readonly disabled: boolean; readonly completing: boolean; readonly onComplete: M },
) =>
  Button(h, { loading: options.completing, size: "lg" })
    .class("w-full")
    .attr("aria-keyshortcuts", "Control+Enter")
    .disabled(options.disabled || options.completing)
    .on("click", options.onComplete)
    .children(
      "Complete sale",
      KbdGroup(h).children(Kbd(h).children("Ctrl"), Kbd(h).children("Enter")),
    );

export const SaleSummary = <M>(
  h: Html.H<M>,
  options: SaleTotals & {
    readonly customerName: string;
    readonly bulkDiscount: number | null;
    readonly validBulkDiscount: boolean;
    readonly canSubmit: boolean;
    readonly completing: boolean;
    readonly onCustomer: (value: string) => M;
    readonly onDiscount: (value: number | null) => M;
    readonly onComplete: M;
  },
) =>
  FrameCard(h, {
    title: "Summary",
    children: [
      h.div.class("flex flex-col gap-4").children(
        h.div.class("grid gap-4 sm:grid-cols-2 xl:grid-cols-1").children(
          FormField(h, {
            id: "customer-name",
            label: "Customer",
            control: [
              Input(h, {
                props: { value: options.customerName },
                onUpdate: ({ value }) => options.onCustomer(value),
                element: h.input
                  .attr("placeholder", "Walk-in customer")
                  .attr("maxlength", String(MAX_CATALOG_NAME_LENGTH)),
              }),
            ],
          }),
          FormField(h, {
            id: "bulk-discount",
            label: "Bulk discount",
            invalid: !options.validBulkDiscount,
            error: options.validBulkDiscount ? undefined : "Enter a discount between 0% and 100%.",
            control: [
              InputGroup(h).children(
                NumberField(h, {
                  key: "bulk-discount",
                  props: { value: options.bulkDiscount, min: 0, max: 100 },
                  input: h.input.attr("aria-label", "Bulk discount percentage"),
                  onEmit: (event) =>
                    event._tag === "Updated" ? options.onDiscount(event.value) : undefined,
                  view: (field) => [field.input],
                }),
                InputGroupAddon(h, { align: "inline-end" }).children(
                  InputGroupText(h).children("%"),
                ),
              ),
            ],
          }),
        ),
        Separator(h),
        h.dl
          .class("flex flex-col gap-1.5 text-sm")
          .children(
            SummaryRow(
              h,
              "Items",
              options.lineCount === 0
                ? EMPTY
                : `${formatCount(options.lineCount, "line")} · ${formatCount(options.unitCount, "unit")}`,
            ),
            SummaryRow(h, "Subtotal", formatPrice(options.subtotal)),
            SummaryRow(
              h,
              "Discount",
              options.discountTotal > 0 ? `−${formatPrice(options.discountTotal)}` : EMPTY,
            ),
            h.div
              .class("mt-2 flex items-baseline justify-between gap-4")
              .children(
                h.dt.class("text-base font-medium").children("Total"),
                h.dd
                  .class("text-2xl font-medium tabular-nums")
                  .children(formatPrice(options.total)),
              ),
          ),
        CompleteSaleButton(h, {
          completing: options.completing,
          disabled: !options.canSubmit,
          onComplete: options.onComplete,
        }),
      ),
    ],
  });

export const SaleCheckoutBar = <M>(
  h: Html.H<M>,
  options: {
    readonly total: number;
    readonly canSubmit: boolean;
    readonly completing: boolean;
    readonly onComplete: M;
  },
) =>
  h.div
    .class(
      "sticky bottom-0 z-10 -mx-4 -mb-4 flex items-center justify-between gap-4 border-t bg-background px-4 py-3 xl:hidden",
    )
    .children(
      h.div
        .class("flex items-baseline gap-2")
        .children(
          h.span.class("text-muted-foreground").children("Total"),
          h.span.class("text-lg font-medium tabular-nums").children(formatPrice(options.total)),
        ),
      CompleteSaleButton(h, {
        completing: options.completing,
        disabled: !options.canSubmit,
        onComplete: options.onComplete,
      }),
    );
