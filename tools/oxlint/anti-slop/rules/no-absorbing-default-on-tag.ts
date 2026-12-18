import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

import { staticPropertyName } from "../shared/effect-source.ts";

const discriminants = new Set(["_tag", "code"]);

function isNeverAnnotated(annotation: ESTree.TSTypeAnnotation | null | undefined): boolean {
  return annotation?.typeAnnotation.type === "TSNeverKeyword";
}

function isNeverGuard(statement: ESTree.Statement): boolean {
  if (statement.type === "BlockStatement") return statement.body.some(isNeverGuard);
  if (statement.type === "VariableDeclaration") {
    return statement.declarations.some(
      (declarator) => declarator.id.type === "Identifier" && isNeverAnnotated(declarator.id.typeAnnotation),
    );
  }
  const expression =
    statement.type === "ExpressionStatement"
      ? statement.expression
      : statement.type === "ReturnStatement"
        ? statement.argument
        : null;
  return (
    expression?.type === "TSSatisfiesExpression" &&
    expression.typeAnnotation.type === "TSNeverKeyword"
  );
}

/** Ban default clauses in switches over a discriminant. */
export const noAbsorbingDefaultOnTagRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow a default clause in a switch over `x._tag` or `x.code` unless it is an exhaustiveness guard; list every case so a new variant fails to compile.",
    },
    messages: {
      absorbing:
        "Remove `default`, or make it only an exhaustiveness guard (`x satisfies never` or `const exhaustive: never = x`). List every case so adding a variant is a compile error instead of a silent fallthrough.",
    },
  },
  createOnce(context) {
    return {
      SwitchStatement(node) {
        const name = staticPropertyName(node.discriminant);
        if (name === null || !discriminants.has(name)) return;
        for (const switchCase of node.cases) {
          if (switchCase.test === null && !switchCase.consequent.some(isNeverGuard)) {
            context.report({ node: switchCase, messageId: "absorbing" });
          }
        }
      },
    };
  },
});
