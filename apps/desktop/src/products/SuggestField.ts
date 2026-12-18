import * as Schema from "effect/Schema";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "@/ui/Autocomplete";

const SuggestFieldMessage = UiSchema.TaggedEnum({
  RequestedOpenSuggestions: {},
  RequestedCloseSuggestions: {},
  UpdatedSuggestionText: { value: Schema.String },
  BlurredSuggestionInput: {},
});

const SuggestFieldEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Blurred: {},
});

const noop = () => undefined;

export const SuggestField = Html.component({
  name: "SuggestField",
  props: Schema.Struct({
    id: Schema.String,
    value: Schema.String,
    suggestions: Schema.Array(Schema.String),
    emptyMessage: Schema.String,
    placeholder: Schema.optional(Schema.String),
    invalid: Schema.optional(Schema.Boolean),
    autoFocus: Schema.optional(Schema.Boolean),
    describedBy: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SuggestFieldMessage,
  events: SuggestFieldEvents,
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    SuggestFieldMessage.match(message, {
      RequestedOpenSuggestions: () => $.evolve({ open: true }),
      RequestedCloseSuggestions: () => $.evolve({ open: false }),
      UpdatedSuggestionText: ({ value }) => $.emit(SuggestFieldEvents.Changed({ value })),
      BlurredSuggestionInput: () => $.emit(SuggestFieldEvents.Blurred()),
    }),
  view: (h, model) => {
    const { autoFocus, describedBy, emptyMessage, id, invalid, placeholder, suggestions, value } =
      h.props;
    const typed = value.trim();
    return Autocomplete(h, {
      key: "autocomplete",
      props: {
        open: model.open,
        value,
        items: suggestions
          .filter((suggestion) => suggestion !== typed)
          .map((suggestion) => ({ value: suggestion, label: suggestion })),
      },
      onEmit: {
        RequestedOpen: () => SuggestFieldMessage.RequestedOpenSuggestions(),
        RequestedClose: () => SuggestFieldMessage.RequestedCloseSuggestions(),
        Updated: ({ value: text }) => SuggestFieldMessage.UpdatedSuggestionText({ value: text }),
        Highlighted: noop,
        Settled: noop,
      },
      view: (autocomplete) =>
        h.div.class("w-full").children(
          AutocompleteInput(h, autocomplete, {
            class: "w-full",
            element: h.input
              .attrs({
                id,
                autocomplete: "off",
                "aria-invalid": invalid === true ? "true" : undefined,
                "aria-describedby": describedBy,
                autofocus: autoFocus === true ? "" : undefined,
              })
              .on("blur", SuggestFieldMessage.BlurredSuggestionInput()),
            placeholder,
          }),
          AutocompletePopup(h, autocomplete, {
            children: [
              AutocompleteEmpty(h, autocomplete).children(emptyMessage),
              AutocompleteList(h, autocomplete).children(
                autocomplete.items.map(({ label, value: item }) =>
                  AutocompleteItem(h, autocomplete, { value: item }).children(
                    h.span.class("truncate").children(label),
                  ),
                ),
              ),
            ],
          }),
        ),
    });
  },
});
