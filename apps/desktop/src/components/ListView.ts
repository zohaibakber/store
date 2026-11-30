import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";

import { DataTable, DataTablePagination, type DataTableOptions } from "@/components/DataTable";
import { cn } from "@/lib/utils";

export interface ListViewOptions<M, Row, C extends View.Children<M>, R = never> {
  readonly table: Omit<DataTableOptions<M, Row, R>, "footer">;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly loading: boolean;
  readonly onPrevious: M;
  readonly onNext: M;
  readonly toolbar?: C;
}

export const ListView = <M, Row, const C extends View.Children<M> = never, R = never>(
  h: Html.H<M>,
  options: ListViewOptions<M, Row, C, R>,
) => {
  const footer = DataTablePagination(h, {
    onNext: options.onNext,
    onPrevious: options.onPrevious,
    page: options.page,
    pageSize: options.pageSize,
    rowCount: options.total,
  });
  return h.div.class("flex flex-col gap-3").children(
    ...(options.toolbar ?? []),
    h.div
      .attr("aria-busy", options.loading ? "true" : "false")
      .class(cn("transition-opacity", options.loading && "opacity-60"))
      .children(DataTable(h, footer === null ? options.table : { ...options.table, footer })),
  );
};
