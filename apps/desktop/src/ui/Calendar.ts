import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import * as DateTime from "effect/DateTime";
import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Calendar as KitCalendar, type CalendarEvents, type CalendarProps } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { slot } from "@/ui/Slot";

type KitCalendarParts = Component.Headless.Parts<typeof KitCalendar>;

const navButton =
  "focus-ring relative flex size-(--cell-size) items-center justify-center rounded-md hover:bg-accent disabled:pointer-events-none disabled:opacity-64";

const dayButton =
  "relative flex size-(--cell-size) items-center justify-center rounded-md text-foreground not-data-selected:hover:bg-accent disabled:pointer-events-none disabled:opacity-64 focus-ring focus-visible:z-1 data-outside-month:text-muted-foreground data-selected:bg-primary data-selected:text-primary-foreground data-selected:data-outside-month:text-primary-foreground data-disabled:pointer-events-none data-disabled:text-muted-foreground data-disabled:line-through data-unavailable:text-muted-foreground data-unavailable:line-through transition-[color,background-color,border-radius,box-shadow] after:pointer-events-none after:absolute after:bottom-1 after:start-1/2 after:z-1 after:size-[3px] after:-translate-x-1/2 after:rounded-full after:transition-colors data-today:after:bg-primary data-today:data-selected:after:bg-primary-foreground data-today:data-disabled:after:bg-foreground/30 text-sm";

type CalendarMonth = KitCalendarParts["months"][number];

const navigation = <M>(h: Html.H<M>, calendar: KitCalendarParts) =>
  h.div
    .class("absolute top-0 z-1 flex w-full justify-between")
    .children(
      slot(
        calendar.previous(h.button.attr("aria-label", "Previous month")),
        "calendar-previous",
        navButton,
      ).children(Icon(h, ArrowLeft01Icon, { class: "rtl:rotate-180" })),
      slot(
        calendar.next(h.button.attr("aria-label", "Next month")),
        "calendar-next",
        navButton,
      ).children(Icon(h, ArrowRight01Icon, { class: "rtl:rotate-180" })),
    );

const monthView = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  calendar: KitCalendarParts,
  month: CalendarMonth,
  caption: C,
) =>
  h.div.class("relative").children(
    h.div
      .class(
        "relative mx-(--cell-size) z-2 mb-1 flex h-(--cell-size) items-center justify-center gap-1 px-1",
      )
      .children(
        slot(month.heading(h.h2), "calendar-heading", "sr-only").children(month.title),
        caption,
      ),
    slot(month.grid(h.table), "calendar-grid", "w-full border-collapse").children(
      h.thead(
        h.tr(
          calendar.weekdays.map((weekday, index) =>
            calendar
              .weekday({ element: h.th, index })
              .class("size-(--cell-size) p-0 text-xs font-medium text-muted-foreground")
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
                  slot(month.day({ element: h.button, date }), "calendar-day", dayButton).children(
                    String(DateTime.getPartUtc(date, "day")),
                  ),
                ),
            ),
          ),
        ),
      ),
    ),
  );

const grid = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  calendar: KitCalendarParts,
  caption: C,
) => [
  navigation(h, calendar),
  h.div
    .class("flex gap-4 flex-row")
    .children(calendar.months.map((month) => monthView(h, calendar, month, caption))),
];

const root = "relative w-fit [--cell-size:--spacing(8)]";

/** `caption` sits between the arrows and names the month, so it can also be the control that picks it. */
export const Calendar = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: View.Child.Options<CalendarProps, CalendarEvents, M> & { readonly caption: C },
) => {
  const { caption, ...child } = options;
  return KitCalendar(h, {
    ...child,
    view: (calendar) =>
      slot(calendar.root(h.div), "calendar", root).children(grid(h, calendar, caption)),
  });
};
