import { SyncProtocolCode } from "@store/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Schema from "effect/Schema";

import type { Actor } from "../authority/engine";
import type { Call } from "./call";
import { Transaction, StorageFault } from "./storage";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const answer = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("ok"),
    json: Schema.String,
    delay: Schema.NullOr(Schema.Number),
    publish: Schema.NullOr(
      Schema.Struct({
        epoch: Schema.String,
        horizon: Schema.String,
        group: Schema.String,
        byteLength: Schema.Number,
        originReplicaId: Schema.String,
      }),
    ),
  }),
  Schema.Struct({
    kind: Schema.Literal("refused"),
    error: Schema.Struct({ code: SyncProtocolCode, message: Schema.String }),
  }),
  Schema.Struct({ kind: Schema.Literal("malformed") }),
]);
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(answer));
const migrations = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));
type Answer = typeof answer.Type;
type Exports = {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?: () => void;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (pointer: number, size: number) => void;
  edge_schema: () => void;
  edge_call: (pointer: number, size: number) => void;
};

export interface Platform {
  now(): number;
  random(out: Uint8Array): void;
}
const platform: Platform = {
  now: Date.now,
  random: (out) => out.set(SecureRandom.randomBytesUnsafe(out.length)),
};

class Instance {
  private readonly wasm: Exports;
  private reply = "";
  private pending: Uint8Array = new Uint8Array();
  private transaction?: Transaction;
  private now = 0;

  constructor(module: WebAssembly.Module, host: Platform) {
    const bytes = (p: number, n: bigint) =>
      new Uint8Array(this.wasm.memory.buffer, p >>> 0, Number(n));
    const instance = new WebAssembly.Instance(module, {
      env: {
        edge_now: () => BigInt(this.now),
        edge_random: (p: number, n: bigint) => host.random(bytes(p, n)),
        edge_reply: (p: number, n: bigint) => {
          this.reply = decoder.decode(bytes(p, n));
        },
        edge_run: (p: number, n: bigint) => {
          if (!this.transaction) throw new StorageFault({ message: "SQL outside transaction" });
          this.pending = encoder.encode(this.transaction.run(decoder.decode(bytes(p, n))));
          return BigInt(this.pending.length);
        },
        edge_take: (p: number, n: bigint) => {
          bytes(p, n).set(this.pending);
          this.pending = new Uint8Array();
        },
      },
    });
    // SAFETY: these exports are the ABI of the edge cdylib built with tools/build-edge.sh.
    this.wasm = instance.exports as Exports;
    this.wasm.__wasm_call_ctors?.();
  }

  upgrade(db: SqlStorage) {
    this.wasm.edge_schema();
    const scripts = migrations(this.reply);
    db.exec("CREATE TABLE IF NOT EXISTS edge_version (version INTEGER PRIMARY KEY)");
    const version = Number(
      db.exec("SELECT coalesce(max(version), 0) AS v FROM edge_version").one().v,
    );
    if (version > scripts.length)
      throw new StorageFault({ message: "Shop schema is newer than this host" });
    for (let i = version; i < scripts.length; i++) {
      db.exec(scripts[i]);
      db.exec("INSERT INTO edge_version VALUES (?)", i + 1);
    }
  }

  get memory() {
    return this.wasm.memory.buffer.byteLength;
  }

  invoke(tx: Transaction, body: Uint8Array, now: number) {
    this.now = now;
    this.transaction = tx;
    this.reply = "";
    const p = this.wasm.blood_alloc(body.length, 16) >>> 0;
    new Uint8Array(this.wasm.memory.buffer, p, body.length).set(body);
    this.wasm.edge_call(p, body.length);
    this.wasm.blood_free(p, body.length);
    this.transaction = undefined;
    const result = decode(this.reply);
    this.reply = "";
    return result;
  }
}

export class Shop {
  private instance?: Instance;
  constructor(
    private storage: DurableObjectStorage,
    private module: WebAssembly.Module,
    private host = platform,
  ) {
    this.instance = new Instance(module, host);
    this.storage.transactionSync(() => this.instance?.upgrade(this.storage.sql));
  }

  get memory() {
    return this.instance?.memory ?? 0;
  }

  call(
    actor: Actor,
    call: Call,
    onCommit?: (db: SqlStorage, result: Extract<Answer, { kind: "ok" }>) => void,
  ): Answer {
    const body = encoder.encode(JSON.stringify({ ...actor, call }));
    const now = this.host.now();
    const instance = (this.instance ??= new Instance(this.module, this.host));
    const cancel = new StorageFault({ message: "Cancel transaction" });
    const run = (tx: Transaction) => {
      let answer: Answer | undefined;
      try {
        return this.storage.transactionSync(() => {
          answer = instance.invoke(tx, body, now);
          if (answer.kind !== "ok" || tx.retry()) throw cancel;
          onCommit?.(this.storage.sql, answer);
          return answer;
        });
      } catch (error) {
        if (error !== cancel || !answer) {
          this.instance = undefined;
          throw error;
        }
        if (answer.kind !== "ok") return answer;
        return undefined;
      }
    };
    const first = new Transaction(this.storage.sql);
    const result = run(first) ?? run(new Transaction(this.storage.sql, first.log));
    if (!result) throw new StorageFault({ message: "Repeated rollback" });
    return result;
  }
}
