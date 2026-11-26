import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Calendar03Icon } from "@hugeicons/core-free-icons";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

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
    }),
  view: (h, model) => {
    const { disabled, id, invalid, name, placeholder = "MM/YY", today, value } = h.props;
    return Popover(h, {
      key: "popover",
      onEmit: {
        RequestedOpen: () => ExpiryPickerMessage.RequestedOpenExpiryCalendar(),
        RequestedClose: () => ExpiryPickerMessage.RequestedCloseExpiryCalendar(),
        Settled: noop,
      },
      props: { align: "end", open: model.open },
      view: (popover) =>
        h.div.children(
          InputGroup(h).children(
            InputGroupInput(h, {
              element: h.input
                .attrs({
                  autocomplete: "off",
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
                    .attr("aria-label", "Pick an expiry date")
                    .disabled(disabled === true),
                })
                .children(Icon(h, Calendar03Icon).attr("aria-hidden", "true")),
            ),
          ),
          PopoverPopup(h, popover, {
            children: [
              Calendar(h, {
                key: "calendar",
                onEmit: {
                  Picked: ({ date }) => ExpiryPickerMessage.PickedExpiryDate({ date }),
                  RequestedMonth: ({ month }) =>
                    ExpiryPickerMessage.RequestedExpiryMonth({ month }),
                },
                props: { month: model.month, today, value },
              }),
            ],
          }),
        ),
    });
  },
});
