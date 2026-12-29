import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Schema from "effect/Schema";

import type { Actor } from "../authority/engine";
import type { Call } from "./call";
import { destinations, requireCopy, type Chunk, type Manifest } from "./source";
import { Shop } from "./wasm";

export interface Previous {
  freeze(token: string): Promise<Manifest>;
  read(token: string, index: number, after: number): Promise<Chunk>;
  release(token: string): Promise<void>;
}

const manifest = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      organization: Schema.String,
      counts: Schema.Array(Schema.Natural),
      digest: Schema.String,
      changes: Schema.Natural,
    }),
  ),
);
const digest = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ digest: Schema.String })),
);
const checkpoint = Schema.decodeUnknownSync(
  Schema.Struct({
    token: Schema.String,
    organization: Schema.String,
    phase: Schema.Literals(["copy", "open", "final", "retired"]),
    position: Schema.Natural,
    cursor: Schema.Natural,
    expected: Schema.NullOr(Schema.String),
  }),
);

// One destination generation per attempt. A retired generation may only
// repeat release. The source remembers retired tokens even if release beats freeze.
export class Copy {
  private readonly db: SqlStorage;
  private readonly shop: Shop;
  constructor(
    private state: DurableObjectState,
    module: WebAssembly.Module,
    private organization: string,
  ) {
    this.db = state.storage.sql;
    this.shop = new Shop(state.storage, module);
    state.storage.transactionSync(() => {
      this.db
        .exec(`CREATE TABLE IF NOT EXISTS edge_copy(id INTEGER PRIMARY KEY, token TEXT, organization TEXT,
      phase TEXT, position INTEGER, cursor INTEGER, expected TEXT)`);
      this.db.exec(
        "INSERT OR IGNORE INTO edge_copy VALUES(1,?,?,'copy',0,0,NULL)",
        SecureRandom.uuidV4Unsafe(),
        organization,
      );
      requireCopy(this.current().organization === organization, "Wrong destination");
    });
  }
  private current() {
    return checkpoint(this.db.exec("SELECT * FROM edge_copy WHERE id=1").one());
  }

  step(previous: Previous) {
    return this.state.blockConcurrencyWhile(async () => {
      const { token, phase, position, cursor, expected } = this.current();
      requireCopy(phase !== "retired", "Retired destination");
      if (phase !== "copy") return true;
      if (expected === null) {
        const frozen = await previous.freeze(token);
        requireCopy(frozen.organization === this.organization, "Wrong source");
        this.db.exec("UPDATE edge_copy SET expected=?", JSON.stringify(frozen));
        return false;
      }
      const table = destinations[position];
      if (table) {
        const chunk = await previous.read(token, position, cursor);
        this.state.storage.transactionSync(() => {
          for (const row of chunk.rows) {
            this.db.exec(`INSERT INTO ${table} VALUES(${row.map(() => "?").join(",")})`, ...row);
          }
          if (chunk.total !== null) {
            requireCopy(
              chunk.total === manifest(expected).counts[position],
              "Source count changed",
            );
            this.db.exec("UPDATE edge_copy SET position=position+1,cursor=0");
          } else {
            requireCopy(chunk.after > cursor, "Copy stalled");
            this.db.exec("UPDATE edge_copy SET cursor=?", chunk.after);
          }
        });
        return false;
      }
      const frozen = manifest(expected);
      requireCopy(frozen.organization === this.organization, "Wrong source");
      for (const [index, name] of destinations.entries()) {
        requireCopy(
          this.db.exec(`SELECT count(*) n FROM ${name}`).one().n === frozen.counts[index],
          "Copy count mismatch in " + name,
        );
      }
      requireCopy(
        this.db.exec("SELECT coalesce(sum(json_array_length(changes)),0) n FROM commits").one()
          .n === frozen.changes,
        "Change count mismatch",
      );
      const result = this.shop.call(
        { organizationId: this.organization, userId: "system" },
        { method: "digest" },
      );
      requireCopy(
        result.kind === "ok" && digest(result.json).digest === frozen.digest,
        "Copy digest mismatch",
      );
      this.db.exec("UPDATE edge_copy SET phase='open'");
      return true;
    });
  }

  async open(previous: Previous) {
    while (!(await this.step(previous))) {
      /* each step checkpoints before the next RPC */
    }
    return this;
  }

  call(actor: Actor, call: Call) {
    const { phase } = this.current();
    requireCopy(phase === "open" || phase === "final", "Destination unavailable");
    requireCopy(
      call.method === "maintain" || actor.organizationId === this.organization,
      "Wrong organization",
    );
    return this.shop.call(actor, call, (db, result) => {
      if (phase === "open" && result.publish !== null)
        db.exec("UPDATE edge_copy SET phase='final'");
    });
  }

  async rollback(previous: Previous) {
    const token = this.state.storage.transactionSync(() => {
      const progress = this.current();
      requireCopy(progress.phase !== "final", "Destination already decided a command");
      this.db.exec("UPDATE edge_copy SET phase='retired'");
      return progress.token;
    });
    await previous.release(token);
  }
}
