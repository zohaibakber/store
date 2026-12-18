import { createRevenueTrendChart, createWeekdayChart } from "@/insights/charts";
import { peakWeekday } from "@/insights/presentation";

const memoByRows = <Rows extends object, Definition>(create: (rows: Rows) => Definition) => {
  const cache = new WeakMap<Rows, Definition>();
  return (rows: Rows): Definition => {
    const cached = cache.get(rows);
    if (cached !== undefined) return cached;
    const created = create(rows);
    cache.set(rows, created);
    return created;
  };
};

export const revenueTrendDefinition = memoByRows(createRevenueTrendChart);

type Weekdays = ReadonlyArray<{ readonly weekday: number; readonly revenue: number }>;

export const weekdayDefinition = memoByRows((weekdays: Weekdays) => {
  const peak = peakWeekday(weekdays);
  return createWeekdayChart(weekdays.map((day) => ({ ...day, peak: day.weekday === peak })));
});
