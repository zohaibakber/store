import type { Html } from "effect/ui/html";

import { DataTable, DataTablePagination, type DataTableOptions } from "@/components/DataTable";

export interface ListViewOptions<M, Row, R = never> {
  readonly table: Omit<DataTableOptions<M, Row, R>, "footer" | "loading">;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly loading: boolean;
  readonly initial?: boolean;
  readonly onPrevious: M;
  readonly onNext: M;
}

export const ListView = <M, Row, R = never>(h: Html.H<M>, options: ListViewOptions<M, Row, R>) => {
  const initial = options.initial === true;
  const footer = initial
    ? h.div.attr("data-slot", "data-table-pagination").class("min-h-10 border-t")
    : DataTablePagination(h, {
        onNext: options.onNext,
        onPrevious: options.onPrevious,
        page: options.page,
        pageSize: options.pageSize,
        rowCount: options.total,
      });
  return h.div
    .attr("aria-busy", options.loading ? "true" : "false")
    .children(DataTable(h, { ...options.table, loading: initial, footer }));
};
