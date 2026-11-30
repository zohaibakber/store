import { ReadFailure } from "@store/contracts/replica";
import { RpcClientError } from "effect/rpc/RpcClientError";
import * as Schema from "effect/Schema";

export const ReadError = Schema.Union([ReadFailure, RpcClientError]);
export type ReadError = typeof ReadError.Type;
