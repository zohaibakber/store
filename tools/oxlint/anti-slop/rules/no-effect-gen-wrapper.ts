import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { unwrapExpression } from "../shared/ast.ts";
import { effectCallName, importsEffect, staticPropertyName } from "../shared/effect-source.ts";

function isEffectGenOrPipedGen(sourceCode: SourceCode, node: unknown): boolean {
  const expr = unwrapExpression(node);
  if (expr === null || expr.type !== "CallExpression") return false;
  if (effectCallName(sourceCode, expr, "Effect") === "gen") return true;
  if (
    expr.callee.type === "MemberExpression" &&
    staticPropertyName(expr.callee) === "pipe"
  ) {
    return isEffectGenOrPipedGen(sourceCode, expr.callee.object);
  }
  return false;
}

function bodyReturnsEffectGen(
  sourceCode: SourceCode,
  body: ESTree.BlockStatement | ESTree.Expression,
): boolean {
  if (body.type !== "BlockStatement") {
    return isEffectGenOrPipedGen(sourceCode, body);
  }
  if (body.body.length !== 1) return false;
  const statement = body.body[0];
  return (
    statement?.type === "ReturnStatement" &&
    statement.argument !== null &&
    isEffectGenOrPipedGen(sourceCode, statement.argument)
  );
}

/** Ban named functions that only wrap and return Effect.gen; use Effect.fn or Effect.fnUntraced. */
export const noEffectGenWrapperRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow named functions that only wrap and return `Effect.gen(...)`; use `Effect.fn(\"Owner.method\")` or `Effect.fnUntraced`.",
    },
    messages: {
      wrap: "Use `Effect.fn(\"Owner.method\")` or `Effect.fnUntraced` instead of wrapping `Effect.gen` in a named function. Move any trailing `.pipe(...)` steps into `Effect.fn`'s trailing transform arguments.",
    },
  },
  createOnce(context) {
    return {
      before() {
        return importsEffect(context.sourceCode.ast);
      },
      FunctionDeclaration(node) {
        if (node.generator || node.async) return;
        if (bodyReturnsEffectGen(context.sourceCode, node.body)) {
          context.report({ node, messageId: "wrap" });
        }
      },
      VariableDeclarator(node) {
        const init = unwrapExpression(node.init);
        if (
          init === null ||
          (init.type !== "ArrowFunctionExpression" && init.type !== "FunctionExpression")
        ) {
          return;
        }
        if (init.generator || init.async) return;
        if (bodyReturnsEffectGen(context.sourceCode, init.body)) {
          context.report({ node: init, messageId: "wrap" });
        }
      },
    };
  },
});
