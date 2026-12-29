import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
export class StorageFault extends Schema.TaggedError<StorageFault>()("StorageFault", {
  message: Schema.String,
}) {}

const cell = Schema.Union([
  Schema.Struct({ t: Schema.Literal("Null") }),
  Schema.Struct({ t: Schema.Literal("Text"), v: Schema.String }),
  Schema.Struct({ t: Schema.Literals(["Int", "Real"]), v: Schema.Number }),
]);
const statement = Schema.Struct({
  kind: Schema.Literals(["begin", "commit", "rollback", "save", "undo", "release", "rows", "exec"]),
  sql: Schema.String,
  params: Schema.Array(cell),
});
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(statement));
const empty = JSON.stringify({ error: null, changes: 0, columns: [], rows: [] });
const unique = JSON.stringify({ error: "unique", changes: 0, columns: [], rows: [] });

function encode(value: SqlStorageValue) {
  if (value === null) return { t: "Null" };
  if (Predicate.isString(value)) return { t: "Text", v: value };
  if (!Predicate.isNumber(value))
    throw new StorageFault({ message: "Unexpected blob in shop storage" });
  if (Number.isInteger(value) && !Number.isSafeInteger(value))
    throw new StorageFault({ message: "Unsafe integer" });
  return { t: Number.isInteger(value) ? "Int" : "Real", v: value };
}

function execute(db: SqlStorage, query: typeof statement.Type) {
  try {
    const cursor = db.exec(query.sql, ...query.params.map((p) => (p.t === "Null" ? null : p.v)));
    const rows = Array.from(cursor.raw(), (row) => row.map(encode));
    return JSON.stringify({
      error: null,
      changes: cursor.rowsWritten,
      columns: cursor.columnNames,
      rows,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) return unique;
    throw error;
  }
}

type Entry = { statement: string; reply: string };

// Command.decide owns one savepoint. On refusal the first transaction is
// cancelled. The second executes everything outside that savepoint normally.
// Inside it we require the identical sequence of SQL and bound values and
// return its original answers without repeating any of the writes.
export class Transaction {
  private savepoint?: string;
  private undone = false;
  private index = 0;
  private started = false;
  private finished = false;
  readonly log: Entry[] = [];
  constructor(
    private db: SqlStorage,
    private replay?: Entry[],
  ) {}

  run(text: string): string {
    const query = decode(text);
    if (this.finished || this.started === (query.kind === "begin"))
      throw new StorageFault({ message: "Invalid transaction boundary" });
    switch (query.kind) {
      case "begin":
        this.started = true;
        return empty;
      case "commit":
        if (this.savepoint !== undefined) throw new StorageFault({ message: "Unclosed savepoint" });
        this.finished = true;
        return empty;
      case "rollback":
        return empty;
      case "save":
        if (this.savepoint !== undefined || this.undone)
          throw new StorageFault({ message: "Nested or repeated savepoint" });
        this.savepoint = query.sql;
        return empty;
      case "undo":
        if (
          this.savepoint !== query.sql ||
          this.undone ||
          (this.replay && this.index !== this.replay.length)
        )
          throw new StorageFault({ message: "Unexpected rollback" });
        this.undone = true;
        return empty;
      case "release":
        if (this.savepoint !== query.sql || (this.replay && !this.undone))
          throw new StorageFault({ message: "Unexpected release" });
        this.savepoint = undefined;
        return empty;
      default: {
        if (this.savepoint === undefined) return execute(this.db, query);
        if (this.undone) throw new StorageFault({ message: "Statement after rollback" });
        if (this.replay) {
          const entry = this.replay[this.index++];
          if (entry?.statement !== text)
            throw new StorageFault({ message: "Refusal replay diverged" });
          return entry.reply;
        }
        const reply = execute(this.db, query);
        this.log.push({ statement: text, reply });
        return reply;
      }
    }
  }

  retry() {
    if (!this.finished || (this.replay && !this.undone))
      throw new StorageFault({ message: "Missing commit or rollback" });
    return this.undone && !this.replay;
  }
}
