import { ArrowDown01Icon, ArrowUp01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import { formatNumber } from "@/lib/format";
import { Button } from "@/ui/Button";
import { CardSurface } from "@/ui/Card";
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
  /** Free text of any length. It takes the spare width and truncates before a figure is cut off. */
  readonly text?: boolean;
  /** Drops the column when the table itself is narrower than 48rem or 60rem. */
  readonly hideBelow?: "48rem" | "60rem" | undefined;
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
  readonly footer?: View.Content<M> | null;
}

const sortIcon = (sort: SortState | undefined, key: string) =>
  sort?.key !== key ? UnfoldMoreIcon : sort.direction === "asc" ? ArrowUp01Icon : ArrowDown01Icon;

// The app shell scrolls vertically. Skip the table's horizontal overflow
// wrapper and account for the heading in the accessibility tree.
export const tableWindow = (keys: ReadonlyArray<string>, itemSize = 40) => ({
  keys,
  itemSize,
  initialCount: 6,
  overscan: 1,
  scrollContainer: { selector: '[data-scroll-restoration-id="app-content"]' },
  firstPosition: 2,
  setSize: keys.length + 1,
});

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
  const columnClass = (column: DataTableColumn<M, Row, R>, index: number) => [
    column.text === true && "w-2/5 max-w-0",
    column.hideBelow === "48rem" && "@max-3xl:hidden",
    column.hideBelow === "60rem" && "@max-[60rem]:hidden",
    // When the last column drops out, the one before it takes over the card inset.
    index === columns.length - 2 &&
      columns[index + 1]?.hideBelow === "60rem" &&
      "@max-[60rem]:pe-4",
    // Text right after right-aligned figures needs air, or the two read as one.
    index > 0 && columns[index - 1]?.align === "end" && column.align !== "end" && "ps-4",
  ];
  const header = (column: DataTableColumn<M, Row, R>, index: number) => {
    const sortable = column.sortable === true && onSort !== undefined;
    const title = sortable
      ? h.button
          .attr("type", "button")
          .attr("class", "flex h-full cursor-pointer items-center gap-2 select-none")
          .on("click", onSort(column.key))
          .children(
            column.title,
            Icon(h, sortIcon(sort, column.key), {
              class: sort?.key === column.key ? undefined : "opacity-64",
            }),
          )
      : h.div.children(column.head ?? column.title);
    return TableHead(h)
      .class("sticky top-0 z-10 bg-card", ...columnClass(column, index))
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
  const cell = (column: DataTableColumn<M, Row, R>, index: number, row: Row) =>
    TableCell(h)
      .class(column.align === "end" && "text-end tabular-nums", ...columnClass(column, index))
      .children(column.cell(row));
  const rowElement = (row: Row) => {
    let tableRow = TableRow(h).key(rowKey(row));
    if (onRowClick !== undefined) {
      tableRow = tableRow.attr("data-clickable", "").on("click", onRowClick(row));
    }
    if (onRowIntent !== undefined) {
      const intent = onRowIntent(row);
      tableRow = tableRow.on("pointerenter", intent).on("pointerdown", intent);
    }
    return tableRow;
  };
  const cells = (row: Row) => columns.map((column, index) => cell(column, index, row));
  const heading = () => TableHeader(h).children(TableRow(h).children(columns.map(header)));
  const table = () => Table(h);
  const body = () =>
    rows.length === 0
      ? loading
        ? Array.from({ length: skeletonRows }, (_, rowIndex) =>
            TableRow(h)
              .key(`skeleton-${rowIndex}`)
              .attr("aria-hidden", "true")
              .children(
                columns.map((column, colIndex) =>
                  TableCell(h)
                    .class(...columnClass(column, colIndex))
                    .children(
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
      : rows.map((row) => rowElement(row).children(cells(row)));
  // Small tables fit roughly one screen. For larger ones the kit measures
  // actual row heights and owns spacers, focus and accessible row indices.
  const content =
    rows.length <= 20
      ? table().children(heading(), TableBody(h).children(body()))
      : VirtualList(h, {
          key: "table-rows",
          props: tableWindow(rows.map(rowKey)),
          view: (list) =>
            list.table(table()).children(
              heading(),
              list.list(TableBody(h)).children(
                list.items.map((index) => {
                  const row = rows[index]!;
                  return list.item({ element: rowElement(row), index }).children(cells(row));
                }),
              ),
            ),
        });
  return slot(h.div, "data-table", "@container flex w-full flex-col").children(
    CardSurface(h)
      .class("*:data-[slot=table-container]:overflow-x-visible")
      .children(content, footer),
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
    "flex min-h-10 items-center justify-between gap-2 border-t px-4 py-1",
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
