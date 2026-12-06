import { HistoryCursor } from "@store/contracts/replica";
import * as Schema from "effect/Schema";

export const HISTORY_PAGE_SIZE = 50;

export const historyPayload = (limit: number, before: HistoryCursor | undefined) =>
  before === undefined ? { limit } : { limit, before };

export const HistoryRows = <Row extends Schema.Top>(row: Row) =>
  Schema.Struct({
    rows: Schema.Array(row),
    hasMore: Schema.Boolean,
    next: Schema.NullOr(HistoryCursor),
  });
