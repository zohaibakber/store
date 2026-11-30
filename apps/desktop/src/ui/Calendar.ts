import type { Component, View } from "@effect/ui";
import {
  Calendar as KitCalendar,
  RangeCalendar as KitRangeCalendar,
  type CalendarEvents,
  type CalendarProps,
  type RangeCalendarEvents,
  type RangeCalendarProps,
} from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import * as DateTime from "effect/DateTime";

import { Icon } from "@/components/Icon";
import { slot } from "@/ui/Slot";

type KitCalendarParts = Component.Headless.Parts<typeof KitCalendar>;

const navButton =
  "relative flex size-(--cell-size) text-base sm:text-sm items-center justify-center rounded-lg text-foreground hover:bg-accent disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0";

const dayButton =
  "relative flex size-(--cell-size) text-base sm:text-sm items-center justify-center rounded-lg text-foreground not-data-selected:hover:bg-accent disabled:pointer-events-none disabled:opacity-64 outline-none focus-visible:z-1 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-outside-month:text-muted-foreground/72 data-selected:bg-primary data-selected:text-primary-foreground data-selected:data-outside-month:text-primary-foreground data-disabled:pointer-events-none data-disabled:text-muted-foreground/72 data-disabled:line-through data-unavailable:text-muted-foreground/72 data-unavailable:line-through transition-[color,background-color,border-radius,box-shadow] after:pointer-events-none after:absolute after:bottom-1 after:start-1/2 after:z-1 after:size-[3px] after:-translate-x-1/2 after:rounded-full after:transition-colors data-today:after:bg-primary data-today:data-selected:after:bg-background data-today:data-disabled:after:bg-foreground/30";

const rangeDay =
  "data-in-range:rounded-none data-in-range:bg-accent data-in-range:text-foreground data-range-start:rounded-s-lg data-range-end:rounded-e-lg data-range-start:bg-primary data-range-start:text-primary-foreground data-range-end:bg-primary data-range-end:text-primary-foreground";

type CalendarMonth = KitCalendarParts["months"][number];

const navigation = <M>(h: Html.H<M>, calendar: KitCalendarParts) =>
  h.div
    .class("absolute top-0 z-1 flex w-full justify-between")
    .children(
      slot(
        calendar.previous(h.button.attr("aria-label", "Previous month")),
        "calendar-previous",
        navButton,
      ).children(Icon(h, ArrowLeft01Icon, { class: "rtl:rotate-180" }).attr("aria-hidden", "true")),
      slot(
        calendar.next(h.button.attr("aria-label", "Next month")),
        "calendar-next",
        navButton,
      ).children(
        Icon(h, ArrowRight01Icon, { class: "rtl:rotate-180" }).attr("aria-hidden", "true"),
      ),
    );

const monthView = <M>(
  h: Html.H<M>,
  calendar: KitCalendarParts,
  month: CalendarMonth,
  day: string,
) =>
  h.div.class("relative").children(
    h.div
      .class(
        "relative mx-(--cell-size) z-2 mb-1 flex h-(--cell-size) items-center justify-center px-1",
      )
      .children(
        slot(
          month.heading(h.h2),
          "calendar-heading",
          "flex h-full items-center gap-2 text-base font-medium sm:text-sm",
        ).children(month.title),
      ),
    slot(month.grid(h.table), "calendar-grid", "w-full border-collapse").children(
      h.thead(
        h.tr(
          calendar.weekdays.map((weekday, index) =>
            calendar
              .weekday({ element: h.th, index })
              .class("size-(--cell-size) p-0 text-xs font-medium text-muted-foreground/72")
              .attr("aria-label", weekday.long)
              .children(weekday.short),
          ),
        ),
      ),
      h.tbody(
        month.weeks.map((week) =>
          h.tr(
            week.map((date) =>
              month
                .cell({ element: h.td, date })
                .class("size-(--cell-size) p-0 py-px text-sm")
                .children(
                  slot(
                    month.day({ element: h.button, date }),
                    "calendar-day",
                    dayButton,
                    day,
                  ).children(String(DateTime.getPartUtc(date, "day"))),
                ),
            ),
          ),
        ),
      ),
    ),
  );

const grid = <M>(h: Html.H<M>, calendar: KitCalendarParts, day: string) => [
  navigation(h, calendar),
  h.div
    .class("flex flex-col gap-4 sm:flex-row")
    .children(calendar.months.map((month) => monthView(h, calendar, month, day))),
];

const root = "relative w-fit [--cell-size:--spacing(10)] sm:[--cell-size:--spacing(9)]";

export const Calendar = <M>(
  h: Html.H<M>,
  options: View.Child.Options<CalendarProps, CalendarEvents, M>,
) =>
  KitCalendar(h, {
    ...options,
    view: (calendar) =>
      slot(calendar.root(h.div), "calendar", root).children(grid(h, calendar, "")),
  });

export const RangeCalendar = <M>(
  h: Html.H<M>,
  options: View.Child.Options<RangeCalendarProps, RangeCalendarEvents, M>,
) =>
  KitRangeCalendar(h, {
    ...options,
    view: (calendar) =>
      slot(calendar.root(h.div), "range-calendar", root).children(grid(h, calendar, rangeDay)),
  });
