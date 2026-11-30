import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/ui/Combobox";
import { Label } from "@/ui/Label";

const FilterComboboxMessage = UiSchema.TaggedEnum({
  RequestedOpenFilterCombobox: {},
  RequestedCloseFilterCombobox: {},
  RequestedFilterInputValue: { text: Schema.String },
  PickedFilterOption: { value: Schema.NullOr(Schema.String) },
});

const FilterComboboxEvents = UiSchema.TaggedEnum({
  PickedOption: { value: Schema.NullOr(Schema.String) },
});

const noop = () => undefined;

export const FilterCombobox = Html.component({
  name: "FilterCombobox",
  props: Schema.Struct({
    label: Schema.String,
    options: Schema.Array(Schema.String),
    value: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean, text: Schema.NullOr(Schema.String) }),
  message: FilterComboboxMessage,
  events: FilterComboboxEvents,
}).make({
  init: () => ({ open: false, text: null }),
  update: ($, message) =>
    FilterComboboxMessage.match(message, {
      RequestedOpenFilterCombobox: () => $.evolve({ open: true }),
      RequestedCloseFilterCombobox: () => $.evolve({ open: false, text: null }),
      RequestedFilterInputValue: ({ text }) => $.evolve({ text }),
      PickedFilterOption: ({ value }) =>
        $.evolve({ open: false, text: null }).emit(FilterComboboxEvents.PickedOption({ value })),
    }),
  view: (h, model) => {
    const { label, options, value } = h.props;
    return h.div.class("flex flex-col gap-1.5").children(
      Label(h).children(label),
      Combobox(h, {
        key: "combobox",
        props: {
          open: model.open,
          value,
          inputValue: model.text ?? value ?? "",
          items: options.map((option) => ({ value: option, label: option })),
        },
        onEmit: {
          RequestedOpen: () => FilterComboboxMessage.RequestedOpenFilterCombobox(),
          RequestedClose: () => FilterComboboxMessage.RequestedCloseFilterCombobox(),
          Picked: ({ value: picked }) =>
            FilterComboboxMessage.PickedFilterOption({
              value: Predicate.isString(picked) ? picked : null,
            }),
          RequestedInputValue: ({ inputValue }) =>
            FilterComboboxMessage.RequestedFilterInputValue({ text: inputValue }),
          Highlighted: noop,
          Settled: noop,
        },
        view: (combobox) =>
          h.div(
            ComboboxInput(h, combobox, { showClear: true, size: "sm" }),
            ComboboxPopup(h, combobox, {
              children: [
                ComboboxEmpty(h, combobox).children("No matches"),
                ComboboxList(h, combobox).children(
                  combobox.items.map((item) =>
                    ComboboxItem(h, combobox, { value: item.value, children: [item.label] }),
                  ),
                ),
              ],
            }),
          ),
      }),
    );
  },
});
