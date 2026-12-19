import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

export const scanById = <Row extends { readonly id: string }, E>(
  limit: number,
  read: (after: string | undefined, limit: number) => Effect.Effect<ReadonlyArray<Row>, E>,
) =>
  Stream.paginate(undefined, (after: string | undefined) =>
    Effect.map(
      read(after, limit),
      (rows) =>
        [
          rows,
          rows.length < limit ? Option.none() : Option.fromUndefinedOr(rows.at(-1)?.id),
        ] as const,
    ),
  );
