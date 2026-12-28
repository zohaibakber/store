import type { Html } from "effect/ui/html";

import { slot } from "@/ui/Slot";

/* The first and last cells carry the 16px inset of the card around the table,
   so a table always sits flush in its card and lines up with the card title. */
const edges = "px-2 first:ps-4 last:pe-4 has-[[role=checkbox]]:w-px";

export const Table = <M>(h: Html.H<M>) =>
  slot(h.table, "table", "w-full border-separate border-spacing-0 text-sm").forward((table) =>
    h.div.attr("data-slot", "table-container").class("w-full overflow-x-auto").children(table),
  );

export const TableHeader = <M>(h: Html.H<M>) => slot(h.thead, "table-header");

export const TableBody = <M>(h: Html.H<M>) =>
  slot(h.tbody, "table-body", "[&>tr:last-child>td]:border-b-0");

export const TableFooter = <M>(h: Html.H<M>) =>
  slot(h.tfoot, "table-footer", "font-medium [&_td]:border-t [&_td]:border-b-0");

export const TableRow = <M>(h: Html.H<M>) =>
  slot(
    h.tr,
    "table-row",
    "relative data-clickable:cursor-pointer data-[state=selected]:bg-accent [tbody>&]:hover:bg-muted",
  );

export const TableHead = <M>(h: Html.H<M>) =>
  slot(
    h.th,
    "table-head",
    "h-8 border-b text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground",
    edges,
  );

export const TableCell = <M>(h: Html.H<M>) =>
  slot(h.td, "table-cell", "h-10 border-b py-0 align-middle whitespace-nowrap", edges);
