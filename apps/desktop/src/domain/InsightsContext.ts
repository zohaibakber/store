import type { InsightsContext, StockPolicy } from "@store/contracts";

export const insightsContextOf = (policy: StockPolicy): InsightsContext => ({
  policy,
  utcOffsetMinutes: -new Date().getTimezoneOffset(),
});
