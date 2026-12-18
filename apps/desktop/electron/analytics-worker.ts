// Must stay the first import: parsers created before it run on the interpreter.
import "effect/schema/SchemaJITCompiler/enable";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodePath from "@effect/platform-node/NodePath";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeWorkerRunner from "@effect/platform-node/NodeWorkerRunner";
import * as Layer from "effect/Layer";
import * as RpcServer from "effect/rpc/RpcServer";
import * as RpcWorker from "effect/rpc/RpcWorker";

import {
  ANALYTICS_WORKER_RPC_CONCURRENCY,
  AnalyticsWorkerBoot,
  AnalyticsWorkerRpcs,
} from "./analytics-rpc";
import { makeAnalyticsWorkerHandlers } from "./analytics-worker-handlers";
import { layerWorkerSentry } from "./sentry-worker";

RpcServer.layer(AnalyticsWorkerRpcs, { concurrency: ANALYTICS_WORKER_RPC_CONCURRENCY }).pipe(
  Layer.provide(makeAnalyticsWorkerHandlers(RpcWorker.initialMessage(AnalyticsWorkerBoot))),
  Layer.provide(RpcServer.layerProtocolWorkerRunner),
  Layer.provide(NodeWorkerRunner.layer),
  Layer.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer)),
  Layer.provide(layerWorkerSentry),
  Layer.launch,
  NodeRuntime.runMain,
);
