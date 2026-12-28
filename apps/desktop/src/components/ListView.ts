import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { DataTable, DataTablePagination, type DataTableOptions } from "@/components/DataTable";

export interface ListViewOptions<M, Row, C extends View.Children<M>, R = never> {
  readonly table: Omit<DataTableOptions<M, Row, R>, "footer" | "loading">;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly loading: boolean;
  readonly initial?: boolean;
  readonly onPrevious: M;
  readonly onNext: M;
  readonly toolbar?: C;
}

export const ListView = <M, Row, const C extends View.Children<M> = never, R = never>(
  h: Html.H<M>,
  options: ListViewOptions<M, Row, C, R>,
) => {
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
    .class("flex flex-col gap-4")
    .children(
      ...(options.toolbar ?? []),
      h.div
        .attr("aria-busy", options.loading ? "true" : "false")
        .children(
          DataTable(
            h,
            footer === null
              ? { ...options.table, loading: initial }
              : { ...options.table, loading: initial, footer },
          ),
        ),
    );
};
