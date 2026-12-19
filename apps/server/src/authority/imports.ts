import {
  ImportId,
  INT4_MAX,
  PARTITION_DIGEST_VERSION,
  PartitionDigest,
  type SyncEntity,
  type SyncProtocolCode,
} from "@store/contracts";
import { syncEntityRows, type SyncEntityRow } from "@store/contracts/entity-rows";
import { sha256Hex } from "@store/contracts/operation-hash";
import {
  authorityState,
  batches,
  catalogImport,
  categories,
  importParts,
  invoiceItems,
  invoices,
  products,
  purchaseOrderItems,
  purchaseOrders,
  stockMovements,
  suppliers,
} from "@store/db/authority.schema";
import type { ReplicaDb } from "@store/sync/authority";
import { and, eq, gt, isNotNull, ne, or, sql as drizzleSql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type { SqlClient } from "effect/sql/SqlClient";

import { partitionDigest } from "./digest";
import { latestWithoutPurchasing, refuse, type Actor, type AuthorityEngine } from "./engine";
import { byteLengthOf, type CommitFanout } from "./frames";
import type { AuthoritySnapshots } from "./snapshots";

const isImportId = Schema.is(ImportId);

const isPartitionDigest = Schema.is(PartitionDigest);

const IMPORT_REFUSAL =
  "This organization already has inventory. A device's data can only be moved into an empty organization.";

const PartEnvelope = Schema.fromJsonString(
  Schema.Struct({
    snapshotId: Schema.String,
    partNumber: Schema.Number,
    rows: Schema.Array(Schema.Json),
  }),
);

const decodePartEnvelope = Schema.decodeUnknownEffect(PartEnvelope);

const decodeFrames = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Schema.Json)));

const decodeFrameHeader = Schema.decodeUnknownOption(
  Schema.Struct({
    entity: Schema.optionalKey(Schema.String),
    entityId: Schema.optionalKey(Schema.String),
  }),
);

const decodeImportResult = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ digest: Schema.String })),
);

const IMPORT_ENTITIES = [
  "category",
  "product",
  "batch",
  "invoice",
  "invoiceItem",
  "supplier",
  "purchaseOrder",
  "purchaseOrderItem",
  "stockMovement",
] as const satisfies ReadonlyArray<SyncEntity>;

type ImportEntity = (typeof IMPORT_ENTITIES)[number];

const isImportEntity = (entity: string | undefined): entity is ImportEntity =>
  IMPORT_ENTITIES.some((known) => known === entity);

const frameSchema = <Row extends Schema.Top>(entity: ImportEntity, row: Row) =>
  Schema.Struct({
    entity: Schema.Literal(entity),
    entityId: Schema.String,
    rowVersion: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
    row,
  });

const frameDecoders = {
  category: Schema.decodeUnknownResult(frameSchema("category", syncEntityRows.category.schema)),
  product: Schema.decodeUnknownResult(frameSchema("product", syncEntityRows.product.schema)),
  batch: Schema.decodeUnknownResult(frameSchema("batch", syncEntityRows.batch.schema)),
  invoice: Schema.decodeUnknownResult(frameSchema("invoice", syncEntityRows.invoice.schema)),
  invoiceItem: Schema.decodeUnknownResult(
    frameSchema("invoiceItem", syncEntityRows.invoiceItem.schema),
  ),
  supplier: Schema.decodeUnknownResult(frameSchema("supplier", syncEntityRows.supplier.schema)),
  purchaseOrder: Schema.decodeUnknownResult(
    frameSchema("purchaseOrder", syncEntityRows.purchaseOrder.schema),
  ),
  purchaseOrderItem: Schema.decodeUnknownResult(
    frameSchema("purchaseOrderItem", syncEntityRows.purchaseOrderItem.schema),
  ),
  stockMovement: Schema.decodeUnknownResult(
    frameSchema("stockMovement", syncEntityRows.stockMovement.schema),
  ),
};

type ImportProblem = { readonly code: SyncProtocolCode; readonly message: string };

const fitsInt4 = (...values: ReadonlyArray<number | null>) =>
  values.every((value) => value === null || Math.abs(value) <= INT4_MAX);

const invalidRow = (entity: ImportEntity, entityId: string | undefined, problem: string) =>
  refuse(
    "INVALID_OPERATION",
    `The import holds an invalid ${entity} row: ${entityId ?? "unnamed"} at ${problem}.`,
  );

const duplicateRecord = () => refuse("ENTITY_CONFLICT", "The import holds the same record twice.");

const decodeTypedFrame = Effect.fnUntraced(function* <E extends ImportEntity>(
  entity: E,
  entityIdHint: string | undefined,
  value: Schema.Json,
  decode: (
    raw: Schema.Json,
  ) => Result.Result<
    { readonly entityId: string; readonly rowVersion: number; readonly row: SyncEntityRow<E> },
    Schema.SchemaError
  >,
) {
  const decoded = decode(value);
  if (Result.isFailure(decoded)) return yield* invalidRow(entity, entityIdHint, "row");
  const { entityId, rowVersion, row } = decoded.success;
  if (row.id !== entityId) return yield* invalidRow(entity, entityId, "entityId");
  const stored = "rowVersion" in row ? row.rowVersion : 1;
  if (stored !== rowVersion) return yield* invalidRow(entity, entityId, "rowVersion");
  return row;
});

const checkBounds = (...values: ReadonlyArray<number | null>) =>
  fitsInt4(...values)
    ? Effect.void
    : refuse("INVALID_OPERATION", "A value in the import is out of range.");

const checkPurchaseOrderItem = (item: SyncEntityRow<"purchaseOrderItem">) => {
  const unitsMatch =
    item.quantityType === "unit"
      ? item.baseUnitQuantity === item.quantity
      : item.baseUnitQuantity % item.quantity === 0;
  if (!unitsMatch) return invalidRow("purchaseOrderItem", item.id, "row.baseUnitQuantity");
  return checkBounds(item.quantity, item.baseUnitQuantity, item.packCost, item.receivedBaseUnits);
};

const checkStockMovement = (movement: SyncEntityRow<"stockMovement">) => {
  const delivery =
    movement.purchaseOrderId === null ||
    (movement.type === "stock_in" &&
      movement.invoiceId === null &&
      movement.packDelta >= 0 &&
      movement.unitDelta >= 0 &&
      movement.packDelta + movement.unitDelta !== 0);
  if (!delivery) return invalidRow("stockMovement", movement.id, "row.purchaseOrderId");
  return checkBounds(movement.packDelta, movement.unitDelta);
};

const isConstraintFailure = (error: EffectDrizzleQueryError) => {
  const cause = error.cause;
  const detail = Cause.isCause(cause)
    ? Option.match(Cause.findErrorOption(cause), {
        onNone: () => Cause.pretty(cause),
        onSome: (unwrapped) =>
          Predicate.isObject(unwrapped)
            ? `${"message" in unwrapped && Predicate.isString(unwrapped.message) ? unwrapped.message : ""} ${"cause" in unwrapped && Predicate.isObject(unwrapped.cause) && "message" in unwrapped.cause && Predicate.isString(unwrapped.cause.message) ? unwrapped.cause.message : ""}`
            : Predicate.isString(unwrapped)
              ? unwrapped
              : "",
      })
    : Predicate.isObject(cause) && "message" in cause && Predicate.isString(cause.message)
      ? cause.message
      : Predicate.isString(cause)
        ? cause
        : "";
  const text = `${error.message} ${detail}`.toLowerCase();
  return text.includes("unique") || text.includes("constraint");
};

const catalogProblemInDb = Effect.fn("AuthorityImports.catalogProblem")(function* (
  db: ReplicaDb,
  organizationId: string,
): Effect.fn.Return<ImportProblem | undefined, unknown> {
  const orphanProduct = yield* db
    .select({ categoryId: products.categoryId })
    .from(products)
    .where(
      and(
        eq(products.organizationId, organizationId),
        drizzleSql`not exists (select 1 from ${categories} where ${categories.organizationId} = ${products.organizationId} and ${categories.id} = ${products.categoryId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanProduct !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Category ${orphanProduct.categoryId} is not in the import.`,
    };
  }
  const strandedBatch = yield* db
    .select({ id: batches.id })
    .from(batches)
    .where(
      and(
        eq(batches.organizationId, organizationId),
        or(gt(batches.packQuantity, 0), gt(batches.unitQuantity, 0)),
        drizzleSql`not exists (select 1 from ${products} where ${products.organizationId} = ${batches.organizationId} and ${products.id} = ${batches.productId})`,
      ),
    )
    .limit(1)
    .get();
  if (strandedBatch !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Batch ${strandedBatch.id} holds stock for a product that is not in the import.`,
    };
  }
  const orphanInvoiceItem = yield* db
    .select({ id: invoiceItems.id })
    .from(invoiceItems)
    .where(
      and(
        eq(invoiceItems.organizationId, organizationId),
        drizzleSql`not exists (select 1 from ${invoices} where ${invoices.organizationId} = ${invoiceItems.organizationId} and ${invoices.id} = ${invoiceItems.invoiceId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanInvoiceItem !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: "The import holds a row that refers to a record it does not contain.",
    };
  }
  const orphanInvoiceMovement = yield* db
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.organizationId, organizationId),
        isNotNull(stockMovements.invoiceId),
        drizzleSql`not exists (select 1 from ${invoices} where ${invoices.organizationId} = ${stockMovements.organizationId} and ${invoices.id} = ${stockMovements.invoiceId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanInvoiceMovement !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: "The import holds a row that refers to a record it does not contain.",
    };
  }
  return undefined;
});

const purchasingProblemInDb = Effect.fn("AuthorityImports.purchasingProblem")(function* (
  db: ReplicaDb,
  organizationId: string,
): Effect.fn.Return<ImportProblem | undefined, unknown> {
  const orphanSupplier = yield* db
    .select({ supplierId: purchaseOrders.supplierId })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.organizationId, organizationId),
        drizzleSql`not exists (select 1 from ${suppliers} where ${suppliers.organizationId} = ${purchaseOrders.organizationId} and ${suppliers.id} = ${purchaseOrders.supplierId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanSupplier !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Supplier ${orphanSupplier.supplierId} is not in the import.`,
    };
  }
  const orphanLine = yield* db
    .select({ purchaseOrderId: purchaseOrderItems.purchaseOrderId })
    .from(purchaseOrderItems)
    .where(
      and(
        eq(purchaseOrderItems.organizationId, organizationId),
        drizzleSql`not exists (select 1 from ${purchaseOrders} where ${purchaseOrders.organizationId} = ${purchaseOrderItems.organizationId} and ${purchaseOrders.id} = ${purchaseOrderItems.purchaseOrderId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanLine !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Purchase order ${orphanLine.purchaseOrderId} is not in the import.`,
    };
  }
  const orphanDelivery = yield* db
    .select({ purchaseOrderId: stockMovements.purchaseOrderId })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.organizationId, organizationId),
        isNotNull(stockMovements.purchaseOrderId),
        drizzleSql`not exists (select 1 from ${purchaseOrders} where ${purchaseOrders.organizationId} = ${stockMovements.organizationId} and ${purchaseOrders.id} = ${stockMovements.purchaseOrderId})`,
      ),
    )
    .limit(1)
    .get();
  if (orphanDelivery !== undefined && orphanDelivery.purchaseOrderId !== null) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Purchase order ${orphanDelivery.purchaseOrderId} is not in the import.`,
    };
  }
  const excessDelivery = yield* db
    .select({ purchaseOrderId: stockMovements.purchaseOrderId })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.organizationId, organizationId),
        isNotNull(stockMovements.purchaseOrderId),
      ),
    )
    .groupBy(stockMovements.purchaseOrderId, stockMovements.productId)
    .having(
      drizzleSql`coalesce((select sum(${purchaseOrderItems.receivedBaseUnits}) from ${purchaseOrderItems} where ${purchaseOrderItems.organizationId} = ${organizationId} and ${purchaseOrderItems.purchaseOrderId} = ${stockMovements.purchaseOrderId} and ${purchaseOrderItems.productId} = ${stockMovements.productId}), 0) < sum(${stockMovements.packDelta} + ${stockMovements.unitDelta})`,
    )
    .limit(1)
    .get();
  if (excessDelivery !== undefined && excessDelivery.purchaseOrderId !== null) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Purchase order ${excessDelivery.purchaseOrderId} holds received stock that does not match its deliveries.`,
    };
  }
  const unmatchedReceipt = yield* db
    .select({ purchaseOrderId: purchaseOrderItems.purchaseOrderId })
    .from(purchaseOrderItems)
    .where(eq(purchaseOrderItems.organizationId, organizationId))
    .groupBy(purchaseOrderItems.purchaseOrderId, purchaseOrderItems.productId)
    .having(
      drizzleSql`sum(${purchaseOrderItems.receivedBaseUnits}) > 0 and not exists (select 1 from ${stockMovements} where ${stockMovements.organizationId} = ${organizationId} and ${stockMovements.purchaseOrderId} = ${purchaseOrderItems.purchaseOrderId} and ${stockMovements.productId} = ${purchaseOrderItems.productId})`,
    )
    .limit(1)
    .get();
  if (unmatchedReceipt !== undefined) {
    return {
      code: "ENTITY_RELATION_INVALID",
      message: `Purchase order ${unmatchedReceipt.purchaseOrderId} holds received stock that does not match its deliveries.`,
    };
  }
  return undefined;
});

export type ImportLimits = {
  readonly maxBytes: number;
  readonly maxRows: number;
  readonly maxParts: number;
};

export type ImportCommitRequest = {
  readonly organizationId: string;
  readonly partCount: number;
  readonly digest: string;
  readonly digestVersion: number;
};

export const makeAuthorityImports = (
  sql: SqlClient,
  engine: AuthorityEngine,
  db: ReplicaDb,
  snapshotsOf: AuthoritySnapshots,
) => {
  const refusal = Effect.fn("AuthorityImports.refusal")(function* () {
    const committed = yield* db.select({ id: catalogImport.id }).from(catalogImport).get();
    if (committed !== undefined) return IMPORT_REFUSAL;
    const state = yield* engine.loadState;
    if (state !== undefined && state.commitSequence > 0) return IMPORT_REFUSAL;
    for (const table of [
      categories,
      products,
      batches,
      invoices,
      invoiceItems,
      stockMovements,
      suppliers,
      purchaseOrders,
      purchaseOrderItems,
    ]) {
      const held = yield* db.select({ id: table.id }).from(table).limit(1).get();
      if (held !== undefined) return IMPORT_REFUSAL;
    }
    return undefined;
  });

  const purchasingGate = Effect.fn("AuthorityImports.purchasingGate")(function* (now: number) {
    const stale = latestWithoutPurchasing(yield* engine.activeReplicas(now));
    if (stale !== undefined) {
      return yield* refuse(
        "REPLICA_SCHEMA_OUTDATED",
        `Update Tabaaq on ${stale.deviceLabel || "another device"} before moving suppliers and purchase orders into this organization.`,
      );
    }
  });

  const insertFrame = Effect.fnUntraced(function* (
    actor: Actor,
    entity: ImportEntity,
    entityIdHint: string | undefined,
    value: Schema.Json,
  ) {
    const owner = {
      organizationId: actor.organizationId,
      createdByUserId: actor.userId,
      updatedByUserId: actor.userId,
    };
    const conflictFor = (
      table: (typeof syncEntityRows)[ImportEntity]["table"],
      id: string,
      secondaryMessage?: string,
    ) =>
      Effect.gen(function* () {
        const existing = yield* db
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.organizationId, actor.organizationId), eq(table.id, id)))
          .limit(1)
          .get();
        if (existing !== undefined) return yield* duplicateRecord();
        if (secondaryMessage !== undefined) {
          return yield* refuse("ENTITY_CONFLICT", secondaryMessage);
        }
        return yield* duplicateRecord();
      });

    switch (entity) {
      case "category": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.category);
        yield* db
          .insert(categories)
          .values({ ...row, ...owner })
          .pipe(
            Effect.catchIf(isConstraintFailure, () =>
              conflictFor(
                categories,
                row.id,
                "The import holds two categories with the same name.",
              ),
            ),
          );
        return false;
      }
      case "product": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.product);
        yield* checkBounds(row.unitsPerPack, row.purchasePrice, row.retailPrice, row.unitPrice);
        yield* db
          .insert(products)
          .values({ ...row, ...owner })
          .pipe(Effect.catchIf(isConstraintFailure, () => conflictFor(products, row.id)));
        return false;
      }
      case "batch": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.batch);
        yield* checkBounds(row.packQuantity, row.unitQuantity);
        yield* db
          .insert(batches)
          .values({ ...row, ...owner })
          .pipe(Effect.catchIf(isConstraintFailure, () => conflictFor(batches, row.id)));
        return false;
      }
      case "invoice": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.invoice);
        yield* checkBounds(row.invoiceNumber, row.total);
        yield* db
          .insert(invoices)
          .values({ ...row, ...owner })
          .pipe(
            Effect.catchIf(isConstraintFailure, () =>
              Effect.gen(function* () {
                const sameId = yield* db
                  .select({ id: invoices.id })
                  .from(invoices)
                  .where(
                    and(eq(invoices.organizationId, actor.organizationId), eq(invoices.id, row.id)),
                  )
                  .limit(1)
                  .get();
                if (sameId !== undefined) return yield* duplicateRecord();
                const sameNumber = yield* db
                  .select({ id: invoices.id })
                  .from(invoices)
                  .where(
                    and(
                      eq(invoices.organizationId, actor.organizationId),
                      eq(invoices.invoiceNumber, row.invoiceNumber),
                    ),
                  )
                  .limit(1)
                  .get();
                if (sameNumber !== undefined) {
                  return yield* refuse(
                    "ENTITY_CONFLICT",
                    "The import holds two sales with the same number.",
                  );
                }
                return yield* duplicateRecord();
              }),
            ),
          );
        return false;
      }
      case "invoiceItem": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.invoiceItem);
        yield* checkBounds(row.quantity, row.baseUnitQuantity, row.salePrice);
        yield* db
          .insert(invoiceItems)
          .values({ ...row, ...owner })
          .pipe(Effect.catchIf(isConstraintFailure, () => conflictFor(invoiceItems, row.id)));
        return false;
      }
      case "supplier": {
        const row = yield* decodeTypedFrame(entity, entityIdHint, value, frameDecoders.supplier);
        yield* db
          .insert(suppliers)
          .values({ ...row, ...owner })
          .pipe(
            Effect.catchIf(isConstraintFailure, () =>
              conflictFor(suppliers, row.id, "The import holds two suppliers with the same name."),
            ),
          );
        return true;
      }
      case "purchaseOrder": {
        const row = yield* decodeTypedFrame(
          entity,
          entityIdHint,
          value,
          frameDecoders.purchaseOrder,
        );
        yield* checkBounds(row.orderNumber, row.total);
        yield* db
          .insert(purchaseOrders)
          .values({ ...row, ...owner })
          .pipe(
            Effect.catchIf(isConstraintFailure, () =>
              conflictFor(
                purchaseOrders,
                row.id,
                "The import holds two purchase orders with the same number.",
              ),
            ),
          );
        return true;
      }
      case "purchaseOrderItem": {
        const row = yield* decodeTypedFrame(
          entity,
          entityIdHint,
          value,
          frameDecoders.purchaseOrderItem,
        );
        yield* checkPurchaseOrderItem(row);
        yield* db
          .insert(purchaseOrderItems)
          .values({ ...row, ...owner })
          .pipe(Effect.catchIf(isConstraintFailure, () => conflictFor(purchaseOrderItems, row.id)));
        return true;
      }
      case "stockMovement": {
        const row = yield* decodeTypedFrame(
          entity,
          entityIdHint,
          value,
          frameDecoders.stockMovement,
        );
        yield* checkStockMovement(row);
        yield* db
          .insert(stockMovements)
          .values({ ...row, organizationId: actor.organizationId, actorUserId: actor.userId })
          .pipe(Effect.catchIf(isConstraintFailure, () => conflictFor(stockMovements, row.id)));
        return row.purchaseOrderId !== null;
      }
    }
  });

  const streamImportParts = Effect.fn("AuthorityImports.streamImportParts")(function* (
    actor: Actor,
    importId: string,
    partCount: number,
    now: number,
  ) {
    const counts = {
      category: 0,
      product: 0,
      batch: 0,
      invoice: 0,
      invoiceItem: 0,
      supplier: 0,
      purchaseOrder: 0,
      purchaseOrderItem: 0,
      stockMovement: 0,
    } satisfies Record<ImportEntity, number>;
    let touchesPurchasing = false;

    yield* Effect.forEach(
      Arr.range(1, partCount),
      (partNumber) =>
        Effect.gen(function* () {
          const part = yield* db
            .select({ framesJson: importParts.framesJson })
            .from(importParts)
            .where(and(eq(importParts.importId, importId), eq(importParts.partNumber, partNumber)))
            .get();
          if (part === undefined) {
            return yield* refuse(
              "INVALID_OPERATION",
              `The import is incomplete: part ${partNumber} of ${partCount} is missing.`,
            );
          }
          const values = yield* decodeFrames(part.framesJson).pipe(Effect.orDie);
          for (const value of values) {
            const header = Option.getOrUndefined(decodeFrameHeader(value));
            const entity = header?.entity;
            if (!isImportEntity(entity)) {
              return yield* refuse(
                "SCHEMA_VERSION_UNSUPPORTED",
                `This server cannot import ${entity ?? "unnamed"} rows.`,
              );
            }
            const touchedPurchasing = yield* insertFrame(actor, entity, header?.entityId, value);
            if (touchedPurchasing) touchesPurchasing = true;
            counts[entity] += 1;
          }
        }),
      { discard: true },
    );

    const catalog = yield* catalogProblemInDb(db, actor.organizationId);
    if (catalog !== undefined) return yield* refuse(catalog.code, catalog.message);
    if (touchesPurchasing) yield* purchasingGate(now);
    const purchasing = yield* purchasingProblemInDb(db, actor.organizationId);
    if (purchasing !== undefined) return yield* refuse(purchasing.code, purchasing.message);

    return IMPORT_ENTITIES.map((entity) => ({ entity, rowCount: counts[entity] }));
  });

  const verified = (digestVersion: number) =>
    digestVersion === PARTITION_DIGEST_VERSION ? partitionDigest(db) : Effect.undefined;

  return {
    stagePart: Effect.fn("AuthorityImports.stagePart")(function* (
      importId: string,
      partNumber: number,
      payload: string,
      now: number,
      limits: ImportLimits,
    ) {
      if (!isImportId(importId)) {
        return yield* refuse("INVALID_OPERATION", "The import id is malformed.");
      }
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > limits.maxParts) {
        return yield* refuse(
          "INVALID_OPERATION",
          `An import holds between 1 and ${limits.maxParts} parts.`,
        );
      }
      const byteLength = byteLengthOf(payload);
      if (byteLength > limits.maxBytes) {
        return yield* refuse(
          "INVALID_OPERATION",
          `An import part holds at most ${limits.maxBytes} bytes.`,
        );
      }
      const part = yield* decodePartEnvelope(payload).pipe(
        Effect.catchTag("SchemaError", () =>
          refuse("INVALID_OPERATION", "The import part is not valid JSON."),
        ),
      );
      if (
        part.snapshotId !== importId ||
        part.partNumber !== partNumber ||
        part.rows.length < 1 ||
        part.rows.length > limits.maxRows
      ) {
        return yield* refuse(
          "INVALID_OPERATION",
          `The import part does not name this import and part, or holds no rows or more than ${limits.maxRows}.`,
        );
      }
      const sha256 = yield* sha256Hex(payload);
      const body = JSON.stringify({ partNumber, byteLength, sha256 });
      return yield* engine.transact(
        Effect.gen(function* () {
          const committed = yield* db
            .select({ importId: catalogImport.importId })
            .from(catalogImport)
            .get();
          if (committed?.importId === importId) return body;
          const refused = yield* refusal();
          if (refused !== undefined) return yield* refuse("ENTITY_CONFLICT", refused);
          yield* db.delete(importParts).where(ne(importParts.importId, importId));
          const stored = {
            byteLength,
            sha256,
            framesJson: JSON.stringify(part.rows),
            receivedAt: now,
          };
          yield* db
            .insert(importParts)
            .values({ importId, partNumber, ...stored })
            .onConflictDoUpdate({
              target: [importParts.importId, importParts.partNumber],
              set: stored,
            });
          return body;
        }),
      );
    }),

    commit: Effect.fn("AuthorityImports.commit")(function* (
      actor: Actor,
      importId: string,
      request: ImportCommitRequest,
      now: number,
      incarnation: string,
    ) {
      if (
        !isImportId(importId) ||
        !Number.isSafeInteger(request.partCount) ||
        request.partCount < 1 ||
        !Number.isSafeInteger(request.digestVersion) ||
        request.digestVersion < 1 ||
        !isPartitionDigest(request.digest)
      ) {
        return yield* refuse("INVALID_OPERATION", "The import request is malformed.");
      }
      if (request.organizationId !== actor.organizationId) {
        return yield* refuse(
          "ORGANIZATION_MISMATCH",
          "The import does not belong to the active organization.",
        );
      }
      return yield* engine.transact(
        Effect.gen(function* () {
          const state = yield* engine.ensureState(actor, now, incarnation);
          const committedFanout = (horizon: string): CommitFanout => ({
            epoch: state.epoch,
            horizon,
            group: "",
            byteLength: 0,
            originReplicaId: "",
          });
          const done = yield* db.select().from(catalogImport).get();
          if (done !== undefined && done.importId === importId) {
            const result = yield* decodeImportResult(done.resultJson).pipe(Effect.orDie);
            if (result.digest === request.digest) {
              yield* db.delete(importParts);
              return {
                json: done.resultJson,
                fanout: committedFanout(String(state.commitSequence)),
              };
            }
          }
          const refused = yield* refusal();
          if (refused !== undefined) return yield* refuse("ENTITY_CONFLICT", refused);
          const arrived = (yield* db
            .select({ partNumber: importParts.partNumber })
            .from(importParts)
            .where(eq(importParts.importId, importId))
            .all()).map((part) => part.partNumber);
          if (
            arrived.length !== request.partCount ||
            Math.min(...arrived) !== 1 ||
            Math.max(...arrived) !== request.partCount
          ) {
            return yield* refuse(
              "INVALID_OPERATION",
              `The import is incomplete: ${arrived.length} of ${request.partCount} parts arrived.`,
            );
          }
          const imported = yield* sql.withTransaction(
            Effect.gen(function* () {
              const counts = yield* streamImportParts(actor, importId, request.partCount, now);
              const digest = yield* verified(request.digestVersion);
              if (digest === undefined) {
                return yield* refuse(
                  "SCHEMA_VERSION_UNSUPPORTED",
                  `This server cannot verify digest version ${request.digestVersion}.`,
                );
              }
              if (digest.digest !== request.digest) {
                return yield* refuse(
                  "INVALID_PAYLOAD_HASH",
                  "The rows that arrived do not match this device's data. Nothing was moved.",
                );
              }
              return { counts, digest };
            }),
          );
          yield* engine.invalidateDigestCache;
          yield* snapshotsOf.clearForImport();
          yield* db
            .update(authorityState)
            .set({ commitSequence: 1, retentionFloor: 1 })
            .where(eq(authorityState.id, state.id));
          const resultJson = JSON.stringify({
            importId,
            horizon: "1",
            entityCounts: imported.counts,
            digest: imported.digest.digest,
            digestVersion: imported.digest.version,
          });
          yield* db.insert(catalogImport).values({
            id: 1,
            importId,
            committedByUserId: actor.userId,
            committedAt: now,
            resultJson,
          });
          yield* db.delete(importParts);
          return { json: resultJson, fanout: committedFanout("1") };
        }),
      );
    }),

    status: Effect.fn("AuthorityImports.status")(function* (importId: string) {
      return yield* engine.transact(
        Effect.gen(function* () {
          const done = yield* db.select().from(catalogImport).get();
          if (done !== undefined && done.importId === importId) {
            return { _tag: "committed" as const, json: done.resultJson };
          }
          const refused = yield* refusal();
          return refused === undefined
            ? { _tag: "none" as const }
            : { _tag: "other" as const, message: refused };
        }),
      );
    }),
  };
};
