import * as Clock from "effect/Clock";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const TICK = "1 minute";

const ClockProviderMessage = UiSchema.TaggedEnum({ Ticked: { now: Schema.Number } });

const ticks = Stream.tick(TICK).pipe(
  Stream.mapEffect(() => Clock.currentTimeMillis),
  Stream.map((now) => ClockProviderMessage.Ticked({ now })),
);

/**
 * The current time for views, seeded by the `now` prop and read from the
 * Effect Clock once a minute after that, so relative dates and expiry
 * warnings come from one source instead of each render reading the wall
 * clock.
 */
export const ClockProvider = Html.component({
  name: "ClockProvider",
  props: Schema.Struct({ now: Schema.Number }),
  model: Schema.Struct({ now: Schema.Number }),
  message: ClockProviderMessage,
  shares: {
    value: ({ model }) => ({ now: model.now }),
    schema: Schema.Struct({ now: Schema.Number }),
    receives: [],
  },
  restore: false,
}).make({
  init: ($) => ({ now: $.props.now }),
  update: ($, message) =>
    ClockProviderMessage.match(message, { Ticked: ({ now }) => $.evolve({ now }) }),
  subscriptions: () => [Subscription.make("clock", ticks)],
});
