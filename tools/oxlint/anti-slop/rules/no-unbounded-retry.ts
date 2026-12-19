import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { propertyKeyName, resolveVariable } from "../shared/ast.ts";
import { effectCallName, laterPipeSteps } from "../shared/effect-source.ts";

const RECURS_FOREVER = /\bSchedule\.(?:spaced|exponential|fibonacci|fixed|windowed|cron|forever)\b/;
const MAY_STOP =
  /\bSchedule\.(?:upTo|take|recurs|during|duration|both|max|while|andThen)\b|\btimes\s*:/;
const TIMEOUTS = new Set(["timeout", "timeoutOption", "timeoutOrElse"]);

function resolveConst(sourceCode: SourceCode, node: ESTree.Node): ESTree.Node {
  if (node.type !== "Identifier") return node;
  const variable = resolveVariable(sourceCode, node);
  if (variable === null || variable.defs.length !== 1) return node;
  const [def] = variable.defs;
  if (
    def?.type === "Variable" &&
    def.parent?.type === "VariableDeclaration" &&
    def.parent.kind === "const" &&
    def.node.type === "VariableDeclarator" &&
    def.node.init !== null
  ) {
    return def.node.init;
  }
  return node;
}

function hasSurroundingTimeout(sourceCode: SourceCode, node: ESTree.CallExpression): boolean {
  const pipedTimeout = laterPipeSteps(node).some((step) => {
    const name = effectCallName(sourceCode, step, "Effect");
    return name !== undefined && TIMEOUTS.has(name);
  });
  if (pipedTimeout) return true;

  const parent = node.parent;
  if (parent?.type === "CallExpression" && parent.arguments[0] === node) {
    const name = effectCallName(sourceCode, parent, "Effect");
    return name !== undefined && TIMEOUTS.has(name);
  }

  return false;
}

export const noUnboundedRetryRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require Effect.retry calls using infinite Schedule combinators to stop after a count, duration, condition, or surrounding Effect.timeout.",
    },
    messages: {
      unboundedRetry:
        "This retry never gives up. Bound it with `times`, `Schedule.upTo`, `Schedule.recurs`, or a surrounding `Effect.timeout`.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const { sourceCode } = context;
        if (effectCallName(sourceCode, node, "Effect") !== "retry") return;

        const policy = node.arguments.at(-1);
        if (policy === undefined || policy.type === "SpreadElement") return;

        const resolved = resolveConst(sourceCode, policy);
        const scheduleProperty =
          resolved.type === "ObjectExpression"
            ? resolved.properties.find(
                (property) =>
                  property.type === "Property" && propertyKeyName(property.key) === "schedule",
              )
            : undefined;

        const text =
          sourceCode.getText(resolved) +
          (scheduleProperty?.type === "Property"
            ? sourceCode.getText(resolveConst(sourceCode, scheduleProperty.value))
            : "");

        if (!RECURS_FOREVER.test(text) || MAY_STOP.test(text)) return;
        if (hasSurroundingTimeout(sourceCode, node)) return;

        context.report({ node, messageId: "unboundedRetry" });
      },
    };
  },
});
