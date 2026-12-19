import { defineRule } from "vite-plus/lint/plugins";

import { effectCallName } from "../shared/effect-source.ts";

const DEFAULT_ALLOWED_FILES = [
  "ShellClient.ts",
  "replica-ports.ts",
  "worker-process.ts",
  "test/",
] as const;

const RPC_CLIENT_CONSTRUCTORS = new Set(["make", "makeNoSerialization"]);

function readAllowedFiles(options: ReadonlyArray<unknown> | undefined): ReadonlyArray<string> {
  const first = options?.[0];
  if (typeof first !== "object" || first === null || Array.isArray(first)) {
    return DEFAULT_ALLOWED_FILES;
  }
  const candidate = (first as { readonly allowedFiles?: unknown }).allowedFiles;
  if (Array.isArray(candidate) && candidate.every((entry) => typeof entry === "string")) {
    return candidate;
  }
  return DEFAULT_ALLOWED_FILES;
}

function isAllowedFile(filename: string, allowedFiles: ReadonlyArray<string>): boolean {
  const normalized = filename.replaceAll("\\", "/");
  return allowedFiles.some((entry) => {
    const pattern = entry.replaceAll("\\", "/");
    if (pattern.endsWith("/")) {
      return normalized.includes(`/${pattern}`) || normalized.startsWith(pattern);
    }
    return normalized === pattern || normalized.endsWith(`/${pattern}`);
  });
}

export const noRpcClientOutsideAdapterRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow `RpcClient.make` and `RpcClient.makeNoSerialization` outside approved RPC adapter modules.",
    },
    messages: {
      outsideAdapter:
        "Do not call `RpcClient.{{method}}` directly here. Consume the typed RPC service layer from an approved adapter module instead.",
    },
    schema: [
      {
        type: "object",
        properties: {
          allowedFiles: {
            type: "array",
            items: { type: "string" },
          },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allowedFiles: [...DEFAULT_ALLOWED_FILES] }],
  },
  createOnce(context) {
    return {
      before() {
        const allowedFiles = readAllowedFiles(context.options);
        return !isAllowedFile(context.filename, allowedFiles);
      },
      CallExpression(node) {
        const method = effectCallName(context.sourceCode, node, "RpcClient");
        if (method === undefined || !RPC_CLIENT_CONSTRUCTORS.has(method)) return;
        context.report({
          node,
          messageId: "outsideAdapter",
          data: { method },
        });
      },
    };
  },
});
