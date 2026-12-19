import { ArrowDown01Icon, ArrowUp01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/Button";
import { Frame } from "@/ui/Frame";
import { Skeleton } from "@/ui/Skeleton";
import { slot } from "@/ui/Slot";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";

export type SortDirection = "asc" | "desc";

export interface SortState {
  readonly key: string;
  readonly direction: SortDirection;
}

export const nextSort = (current: SortState | undefined, key: string): SortState | undefined =>
  current?.key !== key
    ? { direction: "asc", key }
    : current.direction === "asc"
      ? { direction: "desc", key }
      : undefined;

export interface DataTableColumn<M, Row, R = never> {
  readonly key: string;
  readonly title: string;
  readonly head?: View.Content<M, R>;
  readonly cell: (row: Row) => View.Content<M, R> | string;
  readonly align?: "start" | "end";
  readonly sortable?: boolean;
}

export interface DataTableOptions<M, Row, R = never> {
  readonly columns: ReadonlyArray<DataTableColumn<M, Row, R>>;
  readonly rows: ReadonlyArray<Row>;
  readonly rowKey: (row: Row) => string;
  readonly sort?: SortState | undefined;
  readonly onSort?: (key: string) => M;
  readonly onRowClick?: (row: Row) => M;
  readonly onRowIntent?: (row: Row) => M;
  readonly empty?: string;
  readonly loading?: boolean;
  readonly skeletonRows?: number;
  readonly footer?: View.Content<M>;
}

const sortIcon = (sort: SortState | undefined, key: string) =>
  sort?.key !== key ? UnfoldMoreIcon : sort.direction === "asc" ? ArrowUp01Icon : ArrowDown01Icon;

export const DataTable = <M, Row, R = never>(
  h: Html.H<M>,
  options: DataTableOptions<M, Row, R>,
) => {
  const {
    columns,
    empty = "No results.",
    footer,
    loading = false,
    onRowClick,
    onRowIntent,
    onSort,
    rowKey,
    rows,
    skeletonRows = 8,
    sort,
  } = options;
  const header = (column: DataTableColumn<M, Row, R>) => {
    const sortable = column.sortable === true && onSort !== undefined;
    const title = sortable
      ? h.button
          .attr("type", "button")
          .attr("class", "flex h-full cursor-pointer items-center gap-2 select-none")
          .on("click", onSort(column.key))
          .children(
            column.title,
            Icon(h, sortIcon(sort, column.key), {
              class: cn(
                "size-4 shrink-0 opacity-80",
                sort?.key !== column.key && "text-muted-foreground",
              ),
            }),
          )
      : h.div.children(column.head ?? column.title);
    return TableHead(h)
      .attr("class", "h-8")
      .attr(
        "aria-sort",
        !sortable
          ? undefined
          : sort?.key !== column.key
            ? "none"
            : sort.direction === "asc"
              ? "ascending"
              : "descending",
      )
      .children(
        column.align === "end"
          ? h.div.attr("class", "flex justify-end text-end").children(title)
          : title,
      );
  };
  const cell = (column: DataTableColumn<M, Row, R>, row: Row) =>
    TableCell(h).children(
      column.align === "end"
        ? h.div.attr("class", "text-end tabular-nums").children(column.cell(row))
        : column.cell(row),
    );
  const body =
    rows.length === 0
      ? loading
        ? Array.from({ length: skeletonRows }, (_, rowIndex) =>
            TableRow(h)
              .key(`skeleton-${rowIndex}`)
              .attr("aria-hidden", "true")
              .children(
                columns.map((column, colIndex) =>
                  TableCell(h).children(
                    h.div
                      .class(column.align === "end" ? "flex justify-end" : undefined)
                      .children(
                        Skeleton(h).class(
                          "h-4",
                          colIndex === 0 ? "w-36" : column.align === "end" ? "w-14" : "w-20",
                        ),
                      ),
                  ),
                ),
              ),
          )
        : [
            TableRow(h).children(
              TableCell(h)
                .attrs({ colspan: String(columns.length) })
                .attr("class", "h-32 whitespace-normal")
                .children(h.div.attr("class", "text-center text-muted-foreground").children(empty)),
            ),
          ]
      : rows.map((row) => {
          let tableRow = TableRow(h).key(rowKey(row));
          if (onRowClick !== undefined) {
            tableRow = tableRow.attr("data-clickable", "").on("click", onRowClick(row));
          }
          if (onRowIntent !== undefined) {
            const intent = onRowIntent(row);
            tableRow = tableRow.on("pointerenter", intent).on("pointerdown", intent);
          }
          return tableRow.children(columns.map((column) => cell(column, row)));
        });
  return slot(
    h.div,
    "data-table",
    "flex w-full flex-col **:data-[slot=table-head]:bg-background **:data-[slot=table-head]:bg-linear-to-b **:data-[slot=table-head]:from-muted/72 **:data-[slot=table-head]:to-muted/72",
  ).children(
    Frame(h)
      .attr(
        "class",
        "w-full *:data-[slot=table-container]:overflow-x-visible **:data-[slot=table-head]:sticky **:data-[slot=table-head]:top-0 **:data-[slot=table-head]:z-10",
      )
      .children(
        Table(h, { variant: "card" }).children(
          TableHeader(h).children(TableRow(h).children(columns.map(header))),
          TableBody(h).children(body),
        ),
        footer,
      ),
  );
};

export interface DataTablePaginationOptions<M> {
  readonly page: number;
  readonly pageSize: number;
  readonly rowCount: number;
  readonly onPrevious: M;
  readonly onNext: M;
}

export const DataTablePagination = <M>(h: Html.H<M>, options: DataTablePaginationOptions<M>) => {
  const { onNext, onPrevious, page, pageSize, rowCount } = options;
  if (rowCount === 0) return null;
  const first = page * pageSize + 1;
  const last = Math.min((page + 1) * pageSize, rowCount);
  return slot(
    h.div,
    "data-table-pagination",
    "flex min-h-8 items-center justify-between gap-2",
  ).children(
    h.p
      .attr("class", "text-xs text-muted-foreground tabular-nums")
      .children(`${formatNumber(first)}–${formatNumber(last)} of ${formatNumber(rowCount)}`),
    rowCount > pageSize &&
      h.div.attr("class", "flex items-center gap-2").children(
        Button(h, { size: "sm", variant: "outline" })
          .disabled(page === 0)
          .on("click", onPrevious)
          .children("Previous"),
        Button(h, { size: "sm", variant: "outline" })
          .disabled(last >= rowCount)
          .on("click", onNext)
          .children("Next"),
      ),
  );
};
