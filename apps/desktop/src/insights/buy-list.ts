import { moneyToRupees, type ProductInsight } from "@store/contracts";

import { STATUS_META } from "./presentation";

const FORMULA_PREFIX = /^[\s]*[=+@-]/u;

const cell = (value: string | number) => {
  const text = String(value);
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/gu, '""')}"`;
};

const money = (amount: number | null) => (amount === null ? "" : moneyToRupees(amount).toFixed(2));

const HEADER = [
  "Product",
  "Category",
  "Class",
  "Status",
  "Usable units",
  "Units per day",
  "Days of cover",
  "Reorder point",
  "On order units",
  "Order quantity",
  "Order unit",
  "Order base units",
  "Estimated cost",
];

const csvLine = (values: ReadonlyArray<string | number>) => values.map(cell).join(",");

const buyListLine = (insight: ProductInsight): string | null =>
  insight.order === null
    ? null
    : csvLine([
        insight.name,
        insight.categoryName ?? "",
        insight.abc,
        STATUS_META[insight.status].label,
        insight.usableUnits,
        insight.demand.dailyRate.toFixed(2),
        insight.daysOfCover === null ? "" : Math.floor(insight.daysOfCover),
        insight.reorderPoint,
        insight.onOrderUnits,
        insight.order.quantity,
        insight.order.unit,
        insight.order.baseUnits,
        money(insight.order.cost),
      ]);

export const buyListFile = (insights: Iterable<ProductInsight>) =>
  new File(
    [
      [csvLine(HEADER), ...Array.from(insights, buyListLine).filter((line) => line !== null)].join(
        "\r\n",
      ),
    ],
    "buy-list.csv",
    { type: "text/csv;charset=utf-8" },
  );
