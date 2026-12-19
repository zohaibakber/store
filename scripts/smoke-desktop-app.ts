/// <reference types="node" />
import nodeProcess from "node:process";
import * as NodeUrl from "node:url";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Command, Flag } from "effect/cli";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as Ref from "effect/Ref";
import * as RpcTest from "effect/rpc/RpcTest";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Socket from "effect/socket/Socket";
import { SqlClient } from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { layerInventoryReads } from "../packages/client-db/src/reads/handlers.ts";
import { sqliteReplicaFileName } from "../packages/client-db/src/replica/naming.ts";
import { layerNodeLocalReplica } from "../packages/client-db/src/replica/node-sync.ts";
import { layerInventoryStore, StaffGate } from "../packages/client-db/src/store/handlers.ts";
import {
  LOCAL_ORGANIZATION_ID,
  LOCAL_USER_ID,
  Money,
  type ProductId,
} from "../packages/contracts/src/index.ts";
import { InventoryReads, InventoryStore } from "../packages/contracts/src/replica/index.ts";
import { SqliteReplica } from "../packages/sync/src/sql-client.ts";

const DEFAULT_TIMEOUT_SECONDS = 60;
const DAY_MS = 86_400_000;
const MAX_STDERR_LINES = 120;

const SEED_CATEGORY_NAME = "Smoke Test Analgesics";
const SEED_PRODUCT_NAME = "Smoke Test Paracetamol";
const SEED_BATCH_NUMBER = "SMOKE-001";
const SEED_PACK_QUANTITY = 25;
const SEED_UNITS_PER_PACK = 10;
const SEED_STOCK_LABEL = `${SEED_PACK_QUANTITY} packs`;

const LOCAL_REPLICA_KEY = `${LOCAL_ORGANIZATION_ID}-${LOCAL_USER_ID}`;

export class SmokeDesktopError extends Schema.TaggedError<SmokeDesktopError>()(
  "SmokeDesktopError",
  {
    step: Schema.String,
    message: Schema.String,
  },
) {}

const DevToolsTarget = Schema.Struct({
  id: Schema.String,
  type: Schema.String,
  title: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
  webSocketDebuggerUrl: Schema.optional(Schema.String),
});
const DevToolsTargetList = Schema.Array(DevToolsTarget);

const CdpErrorPayload = Schema.Struct({
  code: Schema.optional(Schema.Number),
  message: Schema.String,
});

const CdpRemoteObject = Schema.Struct({
  type: Schema.optional(Schema.String),
  value: Schema.optional(Schema.Union([Schema.String, Schema.Number, Schema.Boolean, Schema.Null])),
  description: Schema.optional(Schema.String),
});

const CdpExceptionDetails = Schema.Struct({
  text: Schema.String,
  exception: Schema.optional(CdpRemoteObject),
});

const CdpResponseResult = Schema.Struct({
  result: Schema.optional(CdpRemoteObject),
  exceptionDetails: Schema.optional(CdpExceptionDetails),
  data: Schema.optional(Schema.String),
});

const CdpConsoleParams = Schema.Struct({
  type: Schema.String,
  args: Schema.optional(Schema.Array(CdpRemoteObject)),
});

const CdpExceptionParams = Schema.Struct({
  exceptionDetails: CdpExceptionDetails,
});

const CdpIncomingMessage = Schema.Struct({
  id: Schema.optional(Schema.Number),
  method: Schema.optional(Schema.String),
  result: Schema.optional(CdpResponseResult),
  error: Schema.optional(CdpErrorPayload),
  params: Schema.optional(Schema.Union([CdpConsoleParams, CdpExceptionParams])),
});
type CdpIncomingMessage = typeof CdpIncomingMessage.Type;

const decodeCdpMessage = Schema.decodeUnknownOption(Schema.fromJsonString(CdpIncomingMessage));
const decodeCdpConsoleParams = Schema.decodeUnknownOption(CdpConsoleParams);
const decodeCdpExceptionParams = Schema.decodeUnknownOption(CdpExceptionParams);

const failStep = (step: string, message: string) => new SmokeDesktopError({ step, message });

type SeedSummary = {
  readonly replicaPath: string;
  readonly productId: ProductId;
  readonly productName: string;
  readonly batchNumber: string;
  readonly packQuantity: number;
};

const localReplicaLayer = (replicaPath: string) =>
  Layer.fresh(
    layerNodeLocalReplica({
      path: replicaPath,
      identity: {
        organizationId: LOCAL_ORGANIZATION_ID,
        userId: LOCAL_USER_ID,
        replicaId: "smoke-desktop-app",
      },
      databaseIdentity: replicaPath,
    }).pipe(Layer.provide(NodeCrypto.layer)),
  );

const seedLocalReplica = Effect.fn("SmokeDesktop.seedLocalReplica")(function* (
  replicaPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const now = yield* Clock.currentTimeMillis;

  yield* fs
    .makeDirectory(path.dirname(replicaPath), { recursive: true })
    .pipe(
      Effect.mapError((error) =>
        failStep("creating replica directory", `Failed to create directory: ${String(error)}`),
      ),
    );

  const seeded = yield* Effect.scoped(
    Effect.gen(function* () {
      const session = yield* Layer.build(localReplicaLayer(replicaPath));
      const store = yield* RpcTest.makeClient(InventoryStore, { flatten: true }).pipe(
        Effect.provide(
          Layer.fresh(
            Layer.provide(
              layerInventoryStore,
              Layer.mergeAll(
                Layer.succeedContext(session),
                StaffGate.layerDisabled,
                NodeCrypto.layer,
              ),
            ),
          ),
        ),
      );

      const category = (yield* store("CreateCategory", {
        name: SEED_CATEGORY_NAME,
        tracksPacks: true,
      })).result;

      const created = (yield* store("CreateProductWithBatch", {
        product: {
          name: SEED_PRODUCT_NAME,
          categoryId: category.id,
          aisle: "A-1",
          composition: "Paracetamol",
          strength: "500mg",
          unitsPerPack: SEED_UNITS_PER_PACK,
          purchasePrice: Money.make(300),
          retailPrice: Money.make(500),
          unitPrice: Money.make(50),
          visible: true,
        },
        batch: {
          batchNumber: SEED_BATCH_NUMBER,
          expiresAt: now + 365 * DAY_MS,
          packQuantity: SEED_PACK_QUANTITY,
          unitQuantity: 0,
        },
      })).result;

      return {
        replicaPath,
        productId: created.product.id,
        productName: created.product.name,
        batchNumber: created.batch.batchNumber ?? SEED_BATCH_NUMBER,
        packQuantity: created.batch.packQuantity,
      } satisfies SeedSummary;
    }),
  ).pipe(
    Effect.mapError((error) =>
      failStep("seeding local replica", `Replica seed failed: ${String(error)}`),
    ),
  );

  yield* Effect.scoped(
    Effect.gen(function* () {
      const reopened = yield* Layer.build(localReplicaLayer(replicaPath));
      const replica = Context.get(reopened, SqliteReplica);
      const reads = yield* RpcTest.makeClient(InventoryReads, { flatten: true }).pipe(
        Effect.provide(
          Layer.fresh(Layer.provide(layerInventoryReads, Layer.succeed(SqlClient, replica.sql))),
        ),
      );

      const byId = yield* reads("ProductsById", { ids: [seeded.productId] });
      const found = byId.products[0];
      if (found === undefined) {
        return yield* failStep(
          "verifying reopened replica",
          `Seeded product ${seeded.productId} missing after reopening ${replicaPath}.`,
        );
      }
      const batch = found.batches.find((entry) => entry.batchNumber === SEED_BATCH_NUMBER);
      if (batch === undefined || batch.packQuantity !== SEED_PACK_QUANTITY) {
        return yield* failStep(
          "verifying reopened replica",
          `Expected batch ${SEED_BATCH_NUMBER} with packQuantity=${SEED_PACK_QUANTITY}, got ${JSON.stringify(found.batches)}.`,
        );
      }

      const page = yield* reads("ProductPage", {
        filters: {},
        sort: { column: "name", direction: "asc" },
        pageIndex: 0,
        pageSize: 20,
      });
      if (!page.products.some((item) => item.name === SEED_PRODUCT_NAME)) {
        return yield* failStep(
          "verifying reopened replica",
          `ProductPage did not include "${SEED_PRODUCT_NAME}" after reopen.`,
        );
      }
    }),
  ).pipe(
    Effect.mapError((error) =>
      error instanceof SmokeDesktopError
        ? error
        : failStep("verifying reopened replica", `Reopen check failed: ${String(error)}`),
    ),
  );

  return seeded;
});

const ciFlagConfig = Config.withDefault(Config.String("CI"), "");
const disableSandboxConfig = Config.withDefault(Config.String("ELECTRON_DISABLE_SANDBOX"), "");

const readConfigFlag = (config: Config.Config<string>) =>
  Effect.gen(function* () {
    return yield* config;
  }).pipe(Effect.orElseSucceed(() => ""));

const needsNoSandboxOnLinux = Effect.fn("SmokeDesktop.needsNoSandbox")(function* (
  executablePath: string,
) {
  if (nodeProcess.platform !== "linux") return false;
  const ci = yield* readConfigFlag(ciFlagConfig);
  const disableSandbox = yield* readConfigFlag(disableSandboxConfig);
  if (ci.length > 0 || disableSandbox === "1") return true;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sandboxHelper = path.join(path.dirname(executablePath), "chrome-sandbox");
  const info = yield* fs.stat(sandboxHelper).pipe(Effect.option);
  if (Option.isNone(info)) return true;
  const mode = info.value.mode;
  const uid = Option.getOrUndefined(info.value.uid);
  const isSuidRoot = uid === 0 && (mode & 0o4000) !== 0;
  return !isSuidRoot;
});

const buildElectronEnv = (tempDir: string, disableSandbox: boolean) => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(nodeProcess.env)) {
    if (value === undefined) continue;
    if (key === "VITE_DEV_SERVER_URL") continue;
    env[key] = value;
  }
  if (nodeProcess.platform === "linux") {
    env["XDG_CONFIG_HOME"] = `${tempDir}/.config`;
    env["XDG_DATA_HOME"] = `${tempDir}/.local/share`;
    env["XDG_CACHE_HOME"] = `${tempDir}/.cache`;
  }
  if (disableSandbox) {
    env["ELECTRON_DISABLE_SANDBOX"] = "1";
  }
  return env;
};

const formatRemoteObject = (obj: typeof CdpRemoteObject.Type): string => {
  if (obj.value !== undefined) return String(obj.value);
  if (obj.description !== undefined) return obj.description;
  return obj.type ?? "<object>";
};

const formatExceptionDetails = (details: typeof CdpExceptionDetails.Type): string => {
  const suffix = details.exception ? `: ${formatRemoteObject(details.exception)}` : "";
  return `${details.text}${suffix}`;
};

type CdpClient = {
  readonly send: (
    method: string,
    params?: Readonly<Record<string, string | number | boolean>>,
  ) => Effect.Effect<typeof CdpResponseResult.Type, SmokeDesktopError>;
  readonly evaluateString: (expression: string) => Effect.Effect<string, SmokeDesktopError>;
  readonly screenshotPngBase64: Effect.Effect<Option.Option<string>>;
  readonly pageErrors: Effect.Effect<ReadonlyArray<string>>;
  readonly consoleErrors: Effect.Effect<ReadonlyArray<string>>;
};

const connectCdp = Effect.fn("SmokeDesktop.connectCdp")(function* (
  wsUrl: string,
  timeout: Duration.Duration,
) {
  const socket = yield* Socket.makeWebSocket(wsUrl, { openTimeout: timeout });
  const reader = yield* socket.reader.pipe(
    Effect.mapError((error) =>
      failStep("connecting to DevTools WebSocket", `WebSocket open failed: ${String(error)}`),
    ),
  );
  const writer = yield* socket.writer;

  const nextId = yield* Ref.make(1);
  const pending = yield* Ref.make(
    new Map<number, Deferred.Deferred<typeof CdpResponseResult.Type, SmokeDesktopError>>(),
  );
  const pageErrorsRef = yield* Ref.make<ReadonlyArray<string>>([]);
  const consoleErrorsRef = yield* Ref.make<ReadonlyArray<string>>([]);
  const decoder = new TextDecoder();

  const failAllPending = (reason: string) =>
    Effect.gen(function* () {
      const inflight = yield* Ref.getAndSet(pending, new Map());
      for (const deferred of inflight.values()) {
        yield* Deferred.fail(deferred, failStep("DevTools protocol", reason));
      }
    });

  const handleMessage = (raw: string) =>
    Effect.gen(function* () {
      const parsed = decodeCdpMessage(raw);
      if (Option.isNone(parsed)) return;
      const msg: CdpIncomingMessage = parsed.value;
      if (msg.id !== undefined) {
        const messageId = msg.id;
        const entry = yield* Ref.modify(pending, (current) => {
          const found = current.get(messageId);
          if (found === undefined) return [undefined, current] as const;
          const next = new Map(current);
          next.delete(messageId);
          return [found, next] as const;
        });
        if (entry === undefined) return;
        if (msg.error !== undefined) {
          yield* Deferred.fail(
            entry,
            failStep("DevTools command", `CDP error: ${msg.error.message}`),
          );
          return;
        }
        yield* Deferred.succeed(entry, msg.result ?? {});
        return;
      }

      if (msg.method === "Runtime.exceptionThrown" && msg.params !== undefined) {
        const payload = decodeCdpExceptionParams(msg.params);
        if (Option.isSome(payload)) {
          const formatted = formatExceptionDetails(payload.value.exceptionDetails);
          yield* Ref.update(pageErrorsRef, (all) => [...all, formatted]);
        }
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params !== undefined) {
        const payload = decodeCdpConsoleParams(msg.params);
        if (Option.isSome(payload) && payload.value.type === "error") {
          const args = payload.value.args ?? [];
          const formatted =
            args.length > 0 ? args.map(formatRemoteObject).join(" ") : "console.error()";
          yield* Ref.update(consoleErrorsRef, (all) => [...all, formatted]);
        }
      }
    });

  yield* Effect.forever(
    Effect.gen(function* () {
      const batch = yield* reader.pull;
      for (const frame of batch) {
        const text = Predicate.isString(frame) ? frame : decoder.decode(frame);
        yield* handleMessage(text);
      }
    }),
  ).pipe(
    Effect.catch((error) => failAllPending(`DevTools socket closed: ${String(error)}`)),
    Effect.forkScoped,
  );

  const send: CdpClient["send"] = Effect.fn("SmokeDesktop.cdpSend")(function* (method, params) {
    const id = yield* Ref.getAndUpdate(nextId, (current) => current + 1);
    const deferred = yield* Deferred.make<typeof CdpResponseResult.Type, SmokeDesktopError>();
    yield* Ref.update(pending, (current) => {
      const next = new Map(current);
      next.set(id, deferred);
      return next;
    });

    const payload = JSON.stringify(params === undefined ? { id, method } : { id, method, params });
    yield* writer
      .write(payload)
      .pipe(
        Effect.mapError((error) =>
          failStep(`CDP ${method}`, `Failed to write CDP request: ${String(error)}`),
        ),
      );

    return yield* Deferred.await(deferred).pipe(
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () =>
          Effect.gen(function* () {
            yield* Ref.update(pending, (current) => {
              const next = new Map(current);
              next.delete(id);
              return next;
            });
            return yield* failStep(`CDP ${method}`, `Timed out waiting for CDP response.`);
          }),
      }),
    );
  });

  const evaluateString: CdpClient["evaluateString"] = Effect.fn("SmokeDesktop.cdpEvaluate")(
    function* (expression) {
      const reply = yield* send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (reply.exceptionDetails !== undefined) {
        return yield* failStep(
          "evaluating script in renderer",
          formatExceptionDetails(reply.exceptionDetails),
        );
      }
      const value = reply.result?.value;
      return value === undefined || value === null ? "" : String(value);
    },
  );

  const screenshotPngBase64 = send("Page.captureScreenshot", { format: "png" }).pipe(
    Effect.map((reply) => Option.fromNullishOr(reply.data)),
    Effect.orElseSucceed(() => Option.none<string>()),
  );

  return {
    send,
    evaluateString,
    screenshotPngBase64,
    pageErrors: Ref.get(pageErrorsRef),
    consoleErrors: Ref.get(consoleErrorsRef),
  } satisfies CdpClient;
});

const waitForPageTarget = Effect.fn("SmokeDesktop.waitForPageTarget")(function* (
  devToolsOrigin: string,
  timeout: Duration.Duration,
) {
  const client = yield* HttpClient.HttpClient;
  const pollOnce = client.get(`${devToolsOrigin}/json/list`).pipe(
    Effect.flatMap(HttpClientResponse.schemaBodyJson(DevToolsTargetList)),
    Effect.mapError((error) =>
      failStep("discovering DevTools page target", `Failed to query /json/list: ${String(error)}`),
    ),
    Effect.flatMap((targets) => {
      const page = targets.find(
        (target) =>
          target.type === "page" &&
          target.webSocketDebuggerUrl !== undefined &&
          !(target.url ?? "").startsWith("devtools://"),
      );
      if (page?.webSocketDebuggerUrl === undefined) {
        return failStep(
          "discovering DevTools page target",
          "No Electron renderer page target yet.",
        );
      }
      return Effect.succeed(page.webSocketDebuggerUrl);
    }),
  );

  return yield* pollOnce.pipe(
    Effect.retry(Schedule.spaced(Duration.millis(200))),
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () =>
        failStep(
          "discovering DevTools page target",
          `No Electron renderer page target appeared at ${devToolsOrigin}/json/list.`,
        ),
    }),
  );
});

const waitForDomCondition = Effect.fn("SmokeDesktop.waitForDomCondition")(function* (
  cdp: CdpClient,
  step: string,
  expression: string,
  timeout: Duration.Duration,
) {
  const check = cdp
    .evaluateString(expression)
    .pipe(
      Effect.flatMap((result) =>
        result === "ok"
          ? Effect.succeed(result)
          : failStep(step, result.length > 0 ? result : `Condition not met during ${step}.`),
      ),
    );

  return yield* check.pipe(
    Effect.retry(Schedule.spaced(Duration.millis(250))),
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () =>
        Effect.gen(function* () {
          const snapshot = yield* cdp
            .evaluateString(
              `JSON.stringify({ href: location.href, title: document.title, text: (document.body?.innerText ?? "").slice(0, 600) })`,
            )
            .pipe(Effect.orElseSucceed(() => "<unavailable>"));
          return yield* failStep(step, `Timed out during ${step}. DOM snapshot: ${snapshot}`);
        }),
    }),
  );
});

const writeFailureArtifacts = Effect.fn("SmokeDesktop.writeFailureArtifacts")(function* (
  artifactsDir: string,
  stdoutLines: ReadonlyArray<string>,
  stderrLines: ReadonlyArray<string>,
  screenshotBase64: Option.Option<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(artifactsDir, { recursive: true }).pipe(Effect.ignore);
  yield* fs
    .writeFileString(path.join(artifactsDir, "electron-stdout.log"), stdoutLines.join("\n"))
    .pipe(Effect.ignore);
  yield* fs
    .writeFileString(path.join(artifactsDir, "electron-stderr.log"), stderrLines.join("\n"))
    .pipe(Effect.ignore);
  if (Option.isSome(screenshotBase64)) {
    const pngBytes = Buffer.from(screenshotBase64.value, "base64");
    yield* fs.writeFile(path.join(artifactsDir, "window.png"), pngBytes).pipe(Effect.ignore);
  }
});

const runElectronSmoke = Effect.fn("SmokeDesktop.runElectronSmoke")(function* (input: {
  readonly executable: string;
  readonly appDir: Option.Option<string>;
  readonly tempDir: string;
  readonly userDataDir: string;
  readonly artifactsDir: string;
  readonly timeout: Duration.Duration;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const hasExecutable = yield* fs.exists(input.executable).pipe(Effect.orElseSucceed(() => false));
  if (!hasExecutable) {
    return yield* failStep(
      "locating Electron executable",
      `Executable not found at ${input.executable}. Run "vp install" or pass --executable <path>.`,
    );
  }

  if (Option.isSome(input.appDir)) {
    const mainBundle = path.join(input.appDir.value, "dist-electron", "main.js");
    const rendererIndex = path.join(input.appDir.value, "dist", "index.html");
    const [hasMain, hasRenderer] = yield* Effect.all([
      fs.exists(mainBundle).pipe(Effect.orElseSucceed(() => false)),
      fs.exists(rendererIndex).pipe(Effect.orElseSucceed(() => false)),
    ]);
    if (!hasMain || !hasRenderer) {
      return yield* failStep(
        "checking built desktop bundles",
        `Unpackaged desktop app at ${input.appDir.value} is not built yet (expected dist/index.html and dist-electron/main.js). Run "vp run --filter @store/desktop build" first.`,
      );
    }
  }

  const disableSandbox = yield* needsNoSandboxOnLinux(input.executable);
  const args = [
    ...(Option.isSome(input.appDir) ? [input.appDir.value] : []),
    `--user-data-dir=${input.userDataDir}`,
    "--remote-debugging-port=0",
    ...(disableSandbox ? ["--no-sandbox"] : []),
  ];
  const env = buildElectronEnv(input.tempDir, disableSandbox);

  const stdoutLinesRef = yield* Ref.make<ReadonlyArray<string>>([]);
  const stderrLinesRef = yield* Ref.make<ReadonlyArray<string>>([]);
  const screenshotRef = yield* Ref.make<Option.Option<string>>(Option.none());

  yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* spawner
        .spawn(
          ChildProcess.make(input.executable, args, {
            env,
            extendEnv: false,
            stdin: "ignore",
            stdout: "pipe",
            stderr: "pipe",
            forceKillAfter: Duration.seconds(10),
          }),
        )
        .pipe(
          Effect.mapError((error) =>
            failStep("spawning Electron", `Could not launch ${input.executable}: ${String(error)}`),
          ),
        );

      const devToolsWs = yield* Deferred.make<string, SmokeDesktopError>();

      yield* child.stdout.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach((line) =>
          Ref.update(stdoutLinesRef, (lines) => {
            const next = [...lines, line];
            return next.length > MAX_STDERR_LINES ? next.slice(-MAX_STDERR_LINES) : next;
          }),
        ),
        Effect.ignore,
        Effect.forkScoped,
      );

      yield* child.stderr.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach((line) =>
          Effect.gen(function* () {
            yield* Ref.update(stderrLinesRef, (lines) => {
              const next = [...lines, line];
              return next.length > MAX_STDERR_LINES ? next.slice(-MAX_STDERR_LINES) : next;
            });
            const match = /DevTools listening on (ws:\/\/\S+)/u.exec(line);
            if (match?.[1] !== undefined) {
              yield* Deferred.succeed(devToolsWs, match[1]);
            }
          }),
        ),
        Effect.ignore,
        Effect.forkScoped,
      );

      yield* child.exitCode.pipe(
        Effect.flatMap((code) =>
          Deferred.fail(
            devToolsWs,
            failStep(
              "waiting for Chromium DevTools",
              `Electron exited with code ${code} before DevTools opened.`,
            ),
          ),
        ),
        Effect.ignore,
        Effect.forkScoped,
      );

      const browserWsUrl = yield* Deferred.await(devToolsWs).pipe(
        Effect.timeoutOrElse({
          duration: input.timeout,
          orElse: () =>
            failStep(
              "waiting for Chromium DevTools",
              `Electron did not open DevTools within ${Duration.toSeconds(input.timeout)}s.`,
            ),
        }),
      );
      const parsedUrl = new URL(browserWsUrl);
      const devToolsOrigin = `http://${parsedUrl.host}`;
      yield* Console.log(`smoke-desktop: DevTools ready at ${devToolsOrigin}`);

      const pageWsUrl = yield* waitForPageTarget(devToolsOrigin, input.timeout);
      const cdp = yield* connectCdp(pageWsUrl, input.timeout);

      const runUiChecks = Effect.gen(function* () {
        yield* cdp.send("Runtime.enable");
        yield* cdp.send("Page.enable");

        const entryState = yield* cdp
          .evaluateString(
            `(() => {
              const buttons = Array.from(document.querySelectorAll("button"));
              const localBtn = buttons.find((b) => (b.textContent ?? "").includes("Continue without an account"));
              if (localBtn) { localBtn.click(); return "clicked-local"; }
              const productsLink = Array.from(document.querySelectorAll("a")).find((a) => (a.textContent ?? "").trim() === "Products");
              if (productsLink) return "workspace-open";
              return "";
            })()`,
          )
          .pipe(
            Effect.flatMap((value) =>
              value === "clicked-local" || value === "workspace-open"
                ? Effect.succeed(value)
                : failStep("waiting for initial screen", "Waiting for Sign-In or Workspace UI."),
            ),
            Effect.retry(Schedule.spaced(Duration.millis(250))),
            Effect.timeoutOrElse({
              duration: input.timeout,
              orElse: () =>
                failStep(
                  "waiting for initial screen",
                  "Neither Sign-In screen nor Workspace shell rendered before timeout.",
                ),
            }),
          );
        yield* Console.log(`smoke-desktop: entry transition (${entryState})`);

        yield* waitForDomCondition(
          cdp,
          "opening Products view in local workspace",
          `(() => {
            const links = Array.from(document.querySelectorAll("a"));
            const products = links.find((a) => (a.textContent ?? "").trim() === "Products");
            if (!products) return "waiting for Products link";
            products.click();
            return "ok";
          })()`,
          input.timeout,
        );

        yield* waitForDomCondition(
          cdp,
          "verifying seeded product and stock in DOM",
          `(() => {
            const text = document.body?.innerText ?? "";
            const hasProduct = text.includes(${JSON.stringify(SEED_PRODUCT_NAME)});
            const hasStock = text.includes(${JSON.stringify(SEED_STOCK_LABEL)});
            if (hasProduct && hasStock) return "ok";
            return "waiting for product/stock (hasProduct=" + hasProduct + ", hasStock=" + hasStock + ")";
          })()`,
          input.timeout,
        );

        const [pageErrors, consoleErrors] = yield* Effect.all([cdp.pageErrors, cdp.consoleErrors]);
        if (pageErrors.length > 0) {
          return yield* failStep(
            "checking renderer page errors",
            `Uncaught page error(s): ${pageErrors.join(" | ")}`,
          );
        }
        if (consoleErrors.length > 0) {
          return yield* failStep(
            "checking renderer console errors",
            `Console error(s): ${consoleErrors.join(" | ")}`,
          );
        }
      });

      yield* runUiChecks.pipe(
        Effect.tapError(() =>
          cdp.screenshotPngBase64.pipe(Effect.flatMap((png) => Ref.set(screenshotRef, png))),
        ),
      );
    }),
  ).pipe(
    Effect.tapError(() =>
      Effect.gen(function* () {
        const [stdoutLines, stderrLines, screenshot] = yield* Effect.all([
          Ref.get(stdoutLinesRef),
          Ref.get(stderrLinesRef),
          Ref.get(screenshotRef),
        ]);
        yield* writeFailureArtifacts(input.artifactsDir, stdoutLines, stderrLines, screenshot);
      }),
    ),
  );
});

const runSmoke = Effect.fn("SmokeDesktop.run")(function* (input: {
  readonly seedOnly: boolean;
  readonly executable: Option.Option<string>;
  readonly app: Option.Option<string>;
  readonly artifactsDir: Option.Option<string>;
  readonly timeout: Option.Option<number>;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const timeoutSeconds = Option.getOrElse(input.timeout, () => DEFAULT_TIMEOUT_SECONDS);
  if (timeoutSeconds < 1) {
    return yield* failStep("validating options", "--timeout must be a positive integer.");
  }
  const timeout = Duration.seconds(timeoutSeconds);

  const tempDir = yield* fs
    .makeTempDirectory({ prefix: "store-desktop-smoke-" })
    .pipe(
      Effect.mapError((error) =>
        failStep("creating temp directory", `Could not create temp directory: ${String(error)}`),
      ),
    );
  const userDataDir = path.join(tempDir, "user-data");
  const replicaPath = path.join(userDataDir, "replicas", sqliteReplicaFileName(LOCAL_REPLICA_KEY));
  const artifactsDir = Option.match(input.artifactsDir, {
    onSome: (dir) => path.resolve(dir),
    onNone: () => path.join(tempDir, "artifacts"),
  });

  const execute = Effect.gen(function* () {
    const seeded = yield* seedLocalReplica(replicaPath);
    yield* Console.log(
      `smoke-desktop: seeded and verified reopened SQLite replica (${seeded.productName}, ${seeded.packQuantity} packs) at ${seeded.replicaPath}`,
    );

    if (input.seedOnly) {
      yield* Console.log("smoke-desktop: --seed-only check passed.");
      return;
    }

    if (Option.isNone(input.executable)) {
      const electronDist = path.join(
        repoRoot,
        "apps",
        "desktop",
        "node_modules",
        "electron",
        "dist",
      );
      const hasElectronDist = yield* fs
        .exists(electronDist)
        .pipe(Effect.orElseSucceed(() => false));
      if (!hasElectronDist) {
        return yield* failStep(
          "locating Electron binary",
          `Unpackaged Electron binary is missing at ${electronDist}. Run "node apps/desktop/node_modules/electron/install.js" or pass --executable <path>.`,
        );
      }
    }

    const executable = Option.match(input.executable, {
      onSome: (explicit) => path.resolve(explicit),
      onNone: () => path.join(repoRoot, "apps", "desktop", "node_modules", ".bin", "electron"),
    });
    const appDir = Option.match(input.app, {
      onSome: (explicit) => Option.some(path.resolve(explicit)),
      onNone: () =>
        Option.isSome(input.executable)
          ? Option.none()
          : Option.some(path.join(repoRoot, "apps", "desktop")),
    });

    yield* runElectronSmoke({
      executable,
      appDir,
      tempDir,
      userDataDir,
      artifactsDir,
      timeout,
    });

    yield* Console.log(
      `smoke-desktop: Electron CDP launch smoke passed ("${SEED_PRODUCT_NAME}" / "${SEED_STOCK_LABEL}" rendered cleanly with zero errors).`,
    );
  });

  const outcome = yield* Effect.result(execute);
  if (outcome._tag === "Success") {
    yield* fs.remove(tempDir, { recursive: true, force: true }).pipe(Effect.ignore);
    return true;
  }

  yield* Console.error(
    `smoke-desktop: FAILED while ${outcome.failure.step}: ${outcome.failure.message}`,
  );
  yield* Console.error(`smoke-desktop: preserved temp data at ${tempDir}`);
  yield* Console.error(`smoke-desktop: failure artifacts at ${artifactsDir}`);
  return false;
});

const smokeDesktopCommand = Command.make(
  "smoke-desktop-app",
  {
    seedOnly: Flag.Boolean("seed-only").pipe(
      Flag.withDescription(
        "Seed the local SQLite replica and verify reopen persistence without launching Electron.",
      ),
      Flag.withDefault(false),
    ),
    executable: Flag.String("executable").pipe(
      Flag.withDescription(
        "Path to an Electron or packaged Tabaaq executable (defaults to unpackaged apps/desktop Electron).",
      ),
      Flag.optional,
    ),
    app: Flag.String("app").pipe(
      Flag.withDescription(
        "Path to an unpackaged Electron app directory (defaults to apps/desktop when --executable is omitted).",
      ),
      Flag.optional,
    ),
    artifactsDir: Flag.String("artifacts-dir").pipe(
      Flag.withDescription("Directory where failure logs and screenshots are saved."),
      Flag.optional,
    ),
    timeout: Flag.Int("timeout").pipe(
      Flag.withDescription(`Per-step timeout in seconds (default ${DEFAULT_TIMEOUT_SECONDS}).`),
      Flag.optional,
    ),
  },
  (input) =>
    runSmoke(input).pipe(
      Effect.flatMap((ok) =>
        Effect.sync(() => {
          if (!ok) nodeProcess.exitCode = 1;
        }),
      ),
    ),
).pipe(
  Command.withDescription(
    "Seed an isolated local workspace SQLite replica and smoke-test Tabaaq Desktop over Chromium CDP.",
  ),
);

const isEntrypoint =
  nodeProcess.argv[1] !== undefined &&
  NodeUrl.pathToFileURL(nodeProcess.argv[1]).href === import.meta.url;

if (isEntrypoint) {
  Command.run(smokeDesktopCommand, { version: "0.0.0" }).pipe(
    Effect.provide(
      Layer.mergeAll(
        NodeServices.layer,
        FetchHttpClient.layer,
        Socket.layerWebSocketConstructorGlobal,
      ),
    ),
    NodeRuntime.runMain,
  );
}
