import {
  ImportId,
  ImportPartNumber,
  type ImportCatalogRequest,
  type ImportCatalogResult,
  type ImportPartReceipt,
  type ImportStatus,
} from "@store/contracts";
import { SyncBadRequest, SyncHttpApi, type SyncHttpError } from "@store/contracts/sync/api";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import type * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";

import { RequestDeadline } from "./pinned-http";

export class ImportRefused extends Schema.TaggedError<ImportRefused>()("ImportRefused", {
  code: Schema.String,
  message: Schema.String,
}) {}

export class ImportUnavailable extends Schema.TaggedError<ImportUnavailable>()(
  "ImportUnavailable",
  { message: Schema.String },
) {}

export type ImportFailure = ImportRefused | ImportUnavailable;

export type ImportClient = {
  readonly stagePart: (
    importId: string,
    partNumber: number,
    bodyText: string,
  ) => Effect.Effect<ImportPartReceipt, ImportFailure>;
  readonly commit: (
    importId: string,
    request: ImportCatalogRequest,
  ) => Effect.Effect<ImportCatalogResult, ImportFailure>;
  readonly status: (importId: string) => Effect.Effect<ImportStatus, ImportFailure>;
};

const deadlines = {
  stagePart: Duration.seconds(60),
  commit: Duration.seconds(120),
  status: Duration.seconds(30),
} satisfies Record<keyof ImportClient, Duration.Duration>;

const RETRIES = 2;

const decodePartReceipt = HttpApiClient.decodeResponse(SyncHttpApi, {
  group: "sync",
  endpoint: "stageImportPart",
});

const decodeUndeclaredRefusal = HttpClientResponse.schemaBodyJson(SyncBadRequest);

const unreachable = () =>
  new ImportUnavailable({
    message: "Tabaaq could not reach the server. Check the connection and try again.",
  });

const unanswerable = () =>
  new ImportRefused({
    code: "STATUS_UNSUPPORTED",
    message: "The server cannot say yet whether this move finished. Try again later.",
  });

const answersLater = (status: number) =>
  status === 401 || status === 408 || status === 429 || status < 400 || status >= 500;

type ClientFailure = SyncHttpError | HttpClientError.HttpClientError | Schema.SchemaError;

const failImport = Effect.fn("ImportClient.failImport")(function* (
  failure: ClientFailure,
  operation: keyof ImportClient,
) {
  switch (failure._tag) {
    case "ServiceUnavailable":
    case "SchemaError":
      return yield* unreachable();
    case "HttpClientError": {
      const response = failure.response;
      if (!response || answersLater(response.status)) return yield* unreachable();
      if (operation === "status" && response.status === 404) return yield* unanswerable();
      if (failure.reason._tag === "DecodeError") {
        const body = yield* decodeUndeclaredRefusal(response).pipe(Effect.option);
        if (body._tag === "Some") return yield* new ImportRefused(body.value.error);
      }
      return yield* new ImportRefused({
        code: "REFUSED",
        message: `The server refused the request (${response.status}).`,
      });
    }
    case "NotFound":
      if (operation === "status") return yield* unanswerable();
      return yield* new ImportRefused(failure.error);
    case "BadRequest":
    case "Forbidden":
    case "Conflict":
      return yield* new ImportRefused(failure.error);
    default: {
      const _exhaustive: never = failure;
      return _exhaustive;
    }
  }
});

const send = <A>(operation: keyof ImportClient, request: Effect.Effect<A, ClientFailure>) =>
  request.pipe(
    Effect.catch((failure) => failImport(failure, operation)),
    Effect.provideService(RequestDeadline, deadlines[operation]),
    Effect.timeoutOrElse({
      duration: deadlines[operation],
      orElse: () => Effect.fail(unreachable()),
    }),
    Effect.retry({
      schedule: Schedule.jittered(Schedule.exponential("500 millis", 2)),
      times: RETRIES,
      while: (failure) => failure._tag === "ImportUnavailable",
    }),
  );

const invalidInput = () =>
  new ImportRefused({
    code: "REFUSED",
    message: "The import identifier or part number is invalid.",
  });

const parseId = (id: string) =>
  id === "." || id === ".."
    ? Effect.fail(invalidInput())
    : ImportId.makeEffect(id).pipe(Effect.mapError(invalidInput));

export const makeImportClient = Effect.fn("ImportClient.make")(function* (
  client: HttpClient.HttpClient,
  apiBaseUrl: string,
) {
  const baseUrl = new URL(apiBaseUrl).origin;
  const sync = yield* HttpApiClient.group(SyncHttpApi, {
    group: "sync",
    httpClient: client,
    baseUrl,
  });
  const urls = HttpApiClient.urlBuilder(SyncHttpApi, { baseUrl });
  return {
    stagePart: Effect.fn("ImportClient.stagePart")(function* (id, index, originalJson) {
      const importId = yield* parseId(id);
      const partNumber = yield* ImportPartNumber.makeEffect(index).pipe(
        Effect.mapError(invalidInput),
      );
      const url = urls.sync.stageImportPart({ params: { importId, partNumber } });
      const request = HttpClientRequest.post(url).pipe(
        HttpClientRequest.bodyText(originalJson, "application/json"),
      );
      return yield* send(
        "stagePart",
        client.execute(request).pipe(Effect.flatMap(decodePartReceipt)),
      );
    }),
    commit: Effect.fn("ImportClient.commit")(function* (id, payload) {
      const importId = yield* parseId(id);
      return yield* send("commit", sync.commitImport({ params: { importId }, payload }));
    }),
    status: Effect.fn("ImportClient.status")(function* (id) {
      const importId = yield* parseId(id);
      return yield* send("status", sync.readImportStatus({ params: { importId } }));
    }),
  } satisfies ImportClient;
});
