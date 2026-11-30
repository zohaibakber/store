import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { failureSurface, staffRefusalCopy, type InventoryFailure } from "@/inventory/errors";

export const Refusal = Schema.Struct({
  error: Schema.NullOr(Schema.String),
  until: Schema.NullOr(Schema.Number),
  now: Schema.Number,
});
export type Refusal = typeof Refusal.Type;

export const NO_REFUSAL: Refusal = { error: null, until: null, now: 0 };

export const remainingMillis = (refusal: Refusal): number =>
  refusal.until === null ? 0 : Math.max(0, refusal.until - refusal.now);

export const isThrottled = (refusal: Refusal): boolean => remainingMillis(refusal) > 0;

export const refusalMessage = (refusal: Refusal): string | null =>
  isThrottled(refusal) ? staffRefusalCopy("throttled", remainingMillis(refusal)) : refusal.error;

export const RefusalFailure = Schema.Struct({
  message: Schema.String,
  until: Schema.NullOr(Schema.Number),
  now: Schema.Number,
});

export const asRefusal = ({ message, now, until }: typeof RefusalFailure.Type): Refusal => ({
  error: until === null ? message : null,
  until,
  now,
});

export const throttleTicks = Stream.fromSchedule(Schedule.spaced("1 second")).pipe(
  Stream.mapEffect(() => Clock.currentTimeMillis),
);

export const refusalOf = (failure: InventoryFailure) =>
  Effect.map(Clock.currentTimeMillis, (now) => {
    const surface = failureSurface(failure);
    const throttled =
      surface._tag === "staff" &&
      surface.reason === "throttled" &&
      surface.retryAfterMillis !== undefined;
    return {
      message: surface.message,
      until: throttled ? now + surface.retryAfterMillis : null,
      now,
    };
  });
