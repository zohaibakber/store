import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Schema from "effect/Schema";

const CommandMenuProviderMessage = UiSchema.TaggedEnum({
  RequestedOpenCommandMenu: {},
  RequestedCloseCommandMenu: {},
});

export const CommandMenuProviderRequests = CommandMenuProviderMessage;

export const CommandMenuProvider = Html.component({
  name: "CommandMenuProvider",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: CommandMenuProviderMessage,
  shares: {
    value: ({ model }) => model.open,
    schema: Schema.Boolean,
    receives: ["RequestedOpenCommandMenu", "RequestedCloseCommandMenu"],
  },
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpenCommandMenu: ($) => $.evolve({ open: true }),
    RequestedCloseCommandMenu: ($) => $.evolve({ open: false }),
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts(
      [
        {
          key: "k",
          message: CommandMenuProviderMessage.RequestedOpenCommandMenu(),
          mod: true,
          whileTyping: true,
        },
      ],
      { capture: true },
    ),
  ],
  parts: (_, model) => ({ open: model.open }),
});
