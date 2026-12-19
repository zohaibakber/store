import { Money, PositiveInt, CatalogName, type CatalogRowWrite } from "@store/contracts";
import { CatalogRefusal, fieldDecider } from "@store/contracts/catalog-refusal";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

export type CatalogActor = {
  readonly organizationId: string;
  readonly userId: string;
  readonly deviceId: string;
};

export type CatalogWriteIds = {
  readonly now: () => number;
  readonly operationId: () => string;
  readonly rowId: () => string;
};

export type CatalogReadableCollection<Row extends { readonly id: string }> = {
  readonly state: {
    get: (id: string) => Row | undefined;
    values: () => Iterable<Row>;
  };
};

export type ProjectionContext<Tables> = {
  readonly actor: CatalogActor;
  readonly commandId: string;
  readonly occurredAt: number;
  readonly ids: CatalogWriteIds;
  readonly tables: Tables;
};

export const requiredRow = <Row>(
  row: Row | undefined,
  label: string,
): Result.Result<Row, CatalogRefusal> =>
  row === undefined
    ? Result.fail(
        new CatalogRefusal({ reason: "missingReference", message: `${label} no longer exists.` }),
      )
    : Result.succeed(row);

export const commandIds = (context: ProjectionContext<unknown>) => ({
  now: () => context.occurredAt,
  operationId: () => context.commandId,
});

export type Projected<Row = void> = {
  readonly writes: ReadonlyArray<CatalogRowWrite>;
  readonly row: Row;
};

const decideNatural = fieldDecider(Schema.Natural);
const decideMoney = fieldDecider(Money);
const decidePositive = fieldDecider(PositiveInt);
const decideCatalogName = fieldDecider(CatalogName);

export const naturalField = (value: number, message: string, field?: string) =>
  decideNatural(value, { message, field });

export const moneyField = (value: number, message: string, field?: string) =>
  decideMoney(value, { message, field });

export const positiveField = (value: number, message: string, field?: string) =>
  decidePositive(value, { message, field });

export const nameField = (
  value: string,
  messages: { readonly empty: string; readonly tooLong?: string },
) => {
  const name = value.trim();
  if (!name) {
    return Result.fail(
      new CatalogRefusal({ reason: "invalidInput", message: messages.empty, field: "name" }),
    );
  }
  return decideCatalogName(name, { message: messages.tooLong, field: "name" });
};
