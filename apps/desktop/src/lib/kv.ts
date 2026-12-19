import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import type * as Schema from "effect/Schema";

export const schemaStore = <S extends Schema.Constraint>(schema: S) =>
  Effect.map(KeyValueStore.KeyValueStore, (store) => {
    const kv = KeyValueStore.toSchemaStore(store, schema);
    return {
      readOr: (key: string, fallback: S["Type"]) =>
        kv.get(key).pipe(
          Effect.map(Option.getOrElse(() => fallback)),
          Effect.orElseSucceed(() => fallback),
        ),
      readOrNull: (key: string) =>
        kv.get(key).pipe(
          Effect.map(Option.getOrNull),
          Effect.orElseSucceed(() => null),
        ),
      write: (key: string, value: S["Type"]) =>
        Effect.ignore(kv.set(key, value), {
          log: "Warn",
          message: `kv.write_failed:${key}`,
        }),
    };
  });
