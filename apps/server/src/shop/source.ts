import { PARTITION_ENTITIES } from "@store/contracts";
import * as Schema from "effect/Schema";

import { StorageFault } from "./storage";

const stamp =
  "createdAt,updatedAt,organizationId,createdByUserId,updatedByUserId,deviceId,operationId,rowVersion";
const entity = (name: string, fields: string) => ({
  name,
  source: name,
  fields: "id," + fields + "," + stamp,
});
const counts = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Natural)),
);
const tables = [
  {
    name: "state",
    source: "authority_state",
    fields: "id,organizationId,incarnation,epoch,commitSequence,retentionFloor,NULL,NULL",
  },
  entity("categories", "name,tracksPacks"),
  entity(
    "products",
    "name,categoryId,aisle,composition,strength,unitsPerPack,purchasePrice,retailPrice,unitPrice,visible",
  ),
  entity("batches", "productId,batchNumber,expiresAt,packQuantity,unitQuantity"),
  entity("invoices", "invoiceNumber,customerName,total"),
  entity(
    "invoice_items",
    "invoiceId,productId,batchId,productName,batchNumber,quantity,quantityType,baseUnitQuantity,salePrice",
  ),
  entity("suppliers", "name,phone,note"),
  entity("purchase_orders", "orderNumber,supplierId,status,note,sentAt,expectedAt,total"),
  entity(
    "purchase_order_items",
    "purchaseOrderId,productId,productName,quantity,quantityType,baseUnitQuantity,packCost,receivedBaseUnits",
  ),
  {
    name: "stock_movements",
    source: "stock_movements",
    fields:
      "id,productId,batchId,invoiceId,purchaseOrderId,type,packDelta,unitDelta,note,organizationId,actorUserId,deviceId,operationId,createdAt",
  },
  {
    name: "replicas",
    source: "replicas",
    fields:
      "replicaId,ownerUserId,deviceLabel,lastClientSequence,registeredAt,lastSeenAt,schemaVersion,coalesce(schemaVersionAt,registeredAt)",
  },
  {
    name: "receipts",
    source: "command_receipts",
    fields:
      "operationId,replicaId,clientSequence,payloadHash,decision,commitSequence,resultJson,receivedAt",
  },
  {
    name: "commits",
    source: "authority_transactions",
    fields: `commitSequence,operationId,decision,
    (SELECT json_group_array(json_object('entity',entity,'action',action,'entityId',entityId,'rowVersion',rowVersion,'row',json(rowJson)))
    FROM (SELECT * FROM authority_changes WHERE commitSequence=t.commitSequence ORDER BY ordinal)),byteLength`,
  },
  {
    name: "snapshots",
    source: "snapshots",
    fields: "snapshotId,horizon,publishedAt,entityCountsJson",
  },
  {
    name: "snapshot_parts",
    source: "snapshot_parts",
    fields: "snapshotId,partNumber,byteLength,sha256,payloadJson",
  },
  {
    name: "leases",
    source: "download_leases",
    fields: "replicaId,snapshotId,pinnedHorizon,expiresAt",
  },
  {
    name: "import_parts",
    source: "import_parts",
    fields: "importId,partNumber,framesJson,receivedAt",
  },
  {
    name: "import",
    source: "catalog_import",
    fields: "id,importId,json_extract(resultJson,'$.digest'),resultJson",
  },
];

export const destinations = tables.map((t) => t.name);
export interface Chunk {
  rows: SqlStorageValue[][];
  after: number;
  total: number | null;
}
export interface Manifest {
  organization: string;
  counts: number[];
  digest: string;
  changes: number;
}

export function requireCopy(ok: boolean, message: string): asserts ok {
  if (!ok) throw new StorageFault({ message });
}

// All old handlers including alarms must enter through serve. The input gate
// drains an in-flight handler before freeze can install its persistent fence.
export class Source {
  private readonly db: SqlStorage;
  constructor(
    private state: DurableObjectState,
    private organization: string,
    private digest: () => Promise<string>,
  ) {
    this.db = state.storage.sql;
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS edge_fence(token TEXT PRIMARY KEY, released INTEGER NOT NULL)",
    );
  }
  private active() {
    return this.db.exec("SELECT token FROM edge_fence WHERE released=0").toArray()[0]?.token;
  }
  serve<A>(f: () => Promise<A>) {
    return this.state.blockConcurrencyWhile(async () => {
      requireCopy(this.active() === undefined, "Shop has moved");
      return f();
    });
  }
  freeze(token: string) {
    return this.state.blockConcurrencyWhile(async () => {
      this.db.exec(
        "INSERT OR IGNORE INTO edge_fence SELECT ?,0 WHERE NOT EXISTS(SELECT 1 FROM edge_fence WHERE released=0)",
        token,
      );
      requireCopy(this.active() === token, "Stale copy token");
      const state = this.db.exec("SELECT organizationId FROM authority_state").toArray()[0];
      requireCopy(!state || state.organizationId === this.organization, "Wrong organization");
      requireCopy(
        !this.db
          .exec(
            "SELECT 1 FROM replicas WHERE ignoredAt IS NOT NULL OR removedAt IS NOT NULL LIMIT 1",
          )
          .toArray().length,
        "Unsupported replica flags",
      );
      return {
        organization: this.organization,
        counts: tables.map((t) =>
          Number(this.db.exec(`SELECT count(*) n FROM ${t.source}`).one().n),
        ),
        changes: Number(this.db.exec("SELECT count(*) n FROM authority_changes").one().n),
        digest: await this.digest(),
      };
    });
  }
  read(token: string, index: number, after: number): Chunk {
    requireCopy(this.active() === token, "Source is not frozen");
    const t = tables[index];
    const rows: SqlStorageValue[][] = [];
    let bytes = 0;
    const cursor = this.db.exec(
      `SELECT rowid,${t.fields} FROM ${t.source} t WHERE rowid>? ORDER BY rowid LIMIT 256`,
      after,
    );
    for (const [id, ...row] of cursor.raw()) {
      if (t.name === "snapshots") {
        const stored = counts(row[3]);
        row[3] = JSON.stringify(
          PARTITION_ENTITIES.map((entity) => ({ entity, rowCount: stored[entity] ?? 0 })),
        );
      }
      rows.push(row);
      after = Number(id);
      bytes += new TextEncoder().encode(JSON.stringify(row)).length;
      if (bytes >= 512 * 1024) break;
    }
    return {
      rows,
      after,
      total:
        rows.length === 0
          ? Number(this.db.exec(`SELECT count(*) n FROM ${t.source}`).one().n)
          : null,
    };
  }
  release(token: string) {
    this.db.exec(
      "INSERT INTO edge_fence VALUES(?,1) ON CONFLICT(token) DO UPDATE SET released=1",
      token,
    );
  }
}
