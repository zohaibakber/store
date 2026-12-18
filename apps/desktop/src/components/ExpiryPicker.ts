import { Calendar03Icon } from "@hugeicons/core-free-icons";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { Button } from "@/ui/Button";
import { Calendar } from "@/ui/Calendar";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/InputGroup";
import { Popover, PopoverPopup } from "@/ui/Popover";

const ExpiryPickerMessage = UiSchema.TaggedEnum({
  UpdatedExpiryText: { text: Schema.String },
  BlurredExpiryInput: {},
  RequestedOpenExpiryCalendar: {},
  RequestedCloseExpiryCalendar: {},
  PickedExpiryDate: { date: Schema.DateTimeUtc },
  RequestedExpiryMonth: { month: Schema.DateTimeUtc },
  PickedExpiryMonthName: { month: Schema.Number },
  PickedExpiryYear: { year: Schema.Number },
});

const ExpiryPickerEvents = UiSchema.TaggedEnum({
  ChangedExpiry: { date: Schema.NullOr(Schema.DateTimeUtc) },
  BlurredExpiry: {},
});

const digitsOf = (text: string) => text.replace(/\D/g, "").slice(0, 6);

const slashedMonthYear = (digits: string) =>
  digits.length <= 2 ? digits : `${digits.slice(0, 2)}/${digits.slice(2)}`;

const lastDayOfTypedMonthYear = (digits: string): Option.Option<DateTime.Utc> => {
  if (digits.length !== 4 && digits.length !== 6) return Option.none();
  const month = Number(digits.slice(0, 2));
  if (month < 1 || month > 12) return Option.none();
  const yearDigits = digits.slice(2);
  const year = yearDigits.length === 2 ? 2000 + Number(yearDigits) : Number(yearDigits);
  return Option.some(DateTime.makeUnsafe(Date.UTC(year, month, 0)));
};

const monthYearText = (date: DateTime.Utc | null) =>
  date === null
    ? ""
    : `${String(DateTime.getPartUtc(date, "month")).padStart(2, "0")}/${String(
        DateTime.getPartUtc(date, "year") % 100,
      ).padStart(2, "0")}`;

const noop = () => undefined;

const MONTH_NAMES = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" }).format(
    Date.UTC(2000, month, 1),
  ),
);

const YEARS_BEFORE = 1;
const YEARS_AFTER = 15;

export const ExpiryPicker = Html.component({
  name: "ExpiryPicker",
  props: Schema.Struct({
    value: Schema.NullOr(Schema.DateTimeUtc),
    today: Schema.DateTimeUtc,
    id: Schema.optional(Schema.String),
    name: Schema.optional(Schema.String),
    placeholder: Schema.optional(Schema.String),
    disabled: Schema.optional(Schema.Boolean),
    invalid: Schema.optional(Schema.Boolean),
    describedBy: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    typed: Schema.NullOr(Schema.String),
    month: Schema.DateTimeUtc,
  }),
  message: ExpiryPickerMessage,
  events: ExpiryPickerEvents,
}).make({
  init: ($) => ({ open: false, typed: null, month: $.props.value ?? $.props.today }),
  update: ($, message) =>
    ExpiryPickerMessage.match(message, {
      UpdatedExpiryText: ({ text }) => {
        const digits = digitsOf(text);
        const typed = $.evolve({ typed: slashedMonthYear(digits) });
        if (digits.length === 0)
          return typed.emit(ExpiryPickerEvents.ChangedExpiry({ date: null }));
        return Option.match(lastDayOfTypedMonthYear(digits), {
          onNone: () => typed,
          onSome: (date) => typed.emit(ExpiryPickerEvents.ChangedExpiry({ date })),
        });
      },
      BlurredExpiryInput: () => $.evolve({ typed: null }).emit(ExpiryPickerEvents.BlurredExpiry()),
      RequestedOpenExpiryCalendar: () => $.evolve({ open: true }),
      RequestedCloseExpiryCalendar: () =>
        $.evolve({ open: false }).emit(ExpiryPickerEvents.BlurredExpiry()),
      PickedExpiryDate: ({ date }) =>
        $.evolve({ open: false, typed: null }).emit(ExpiryPickerEvents.ChangedExpiry({ date })),
      RequestedExpiryMonth: ({ month }) => $.evolve({ month }),
      PickedExpiryMonthName: ({ month }) =>
        $.evolve({
          month: (current) =>
            DateTime.makeUnsafe(Date.UTC(DateTime.getPartUtc(current, "year"), month, 1)),
        }),
      PickedExpiryYear: ({ year }) =>
        $.evolve({
          month: (current) =>
            DateTime.makeUnsafe(Date.UTC(year, DateTime.getPartUtc(current, "month") - 1, 1)),
        }),
    }),
  view: (h, model) => {
    const {
      describedBy,
      disabled,
      id,
      invalid,
      name,
      placeholder = "MM/YY",
      today,
      value,
    } = h.props;
    const triggerId = `${id ?? "expiry"}-calendar-trigger`;
    const shownYear = DateTime.getPartUtc(model.month, "year");
    const todayYear = DateTime.getPartUtc(today, "year");
    const firstYear = Math.min(todayYear - YEARS_BEFORE, shownYear);
    const lastYear = Math.max(todayYear + YEARS_AFTER, shownYear);
    const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);
    const pickerSelect =
      "h-7 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24";
    return Popover(h, {
      key: "popover",
      onEmit: {
        RequestedOpen: () => ExpiryPickerMessage.RequestedOpenExpiryCalendar(),
        RequestedClose: () => ExpiryPickerMessage.RequestedCloseExpiryCalendar(),
        Settled: noop,
      },
      props: { align: "end", open: model.open, triggerId },
      view: (popover) =>
        h.div.children(
          InputGroup(h).children(
            InputGroupInput(h, {
              element: h.input
                .attrs({
                  autocomplete: "off",
                  "aria-describedby": describedBy,
                  "aria-invalid": invalid === true ? "true" : undefined,
                  id,
                  inputmode: "numeric",
                  name,
                  placeholder,
                })
                .on("blur", ExpiryPickerMessage.BlurredExpiryInput()),
              onUpdate: ({ value: text }) => ExpiryPickerMessage.UpdatedExpiryText({ text }),
              props: { disabled, value: model.typed ?? monthYearText(value) },
            }),
            InputGroupAddon(h, { align: "inline-end" }).children(
              popover
                .trigger({
                  element: Button(h, { size: "icon-xs", variant: "ghost" })
                    .attrs({ "aria-label": "Pick an expiry date", id: triggerId })
                    .disabled(disabled === true),
                })
                .children(Icon(h, Calendar03Icon)),
            ),
          ),
          PopoverPopup(h, popover, {
            children: [
              h.div.class("flex flex-col gap-1").children(
                h.div.class("flex gap-2 px-2 pt-1").children(
                  h.select
                    .attr("aria-label", "Month")
                    .class(pickerSelect, "flex-1")
                    .on("change", ({ value: month }) =>
                      ExpiryPickerMessage.PickedExpiryMonthName({ month: Number(month) }),
                    )
                    .children(
                      MONTH_NAMES.map((label, month) =>
                        h.option
                          .attr("value", String(month))
                          .attr(
                            "selected",
                            month === DateTime.getPartUtc(model.month, "month") - 1
                              ? ""
                              : undefined,
                          )
                          .children(label),
                      ),
                    ),
                  h.select
                    .attr("aria-label", "Year")
                    .class(pickerSelect)
                    .on("change", ({ value: year }) =>
                      ExpiryPickerMessage.PickedExpiryYear({ year: Number(year) }),
                    )
                    .children(
                      years.map((year) =>
                        h.option
                          .attr("value", String(year))
                          .attr("selected", year === shownYear ? "" : undefined)
                          .children(String(year)),
                      ),
                    ),
                ),
                Calendar(h, {
                  key: "calendar",
                  onEmit: {
                    Picked: ({ date }) => ExpiryPickerMessage.PickedExpiryDate({ date }),
                    RequestedMonth: ({ month }) =>
                      ExpiryPickerMessage.RequestedExpiryMonth({ month }),
                  },
                  props: { month: model.month, today, value },
                }),
              ),
            ],
          }),
        ),
    });
  },
});
