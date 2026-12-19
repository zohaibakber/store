import { defineRule } from "vite-plus/lint/plugins";

import { unwrapExpression } from "../shared/ast.ts";
import { effectCallName, effectMemberName } from "../shared/effect-source.ts";

const PRIMITIVE_PREDICATES: Readonly<Record<string, string>> = {
  String: "Predicate.isString",
  Number: "Predicate.isNumber",
  Boolean: "Predicate.isBoolean",
  Symbol: "Predicate.isSymbol",
  BigInt: "Predicate.isBigInt",
  Undefined: "Predicate.isUndefined",
  Null: "Predicate.isNull",
};

/** Ban Schema.is(Schema.String) and other primitive guards that Predicate already ships. */
export const noSchemaPrimitiveIsRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow `Schema.is(Schema.String)` and other primitive schema guards; use `Predicate.is*` directly.",
    },
    messages: {
      preferPredicate: "Use `{{replacement}}` from `effect/Predicate` instead of `Schema.is(Schema.{{primitive}})`.",
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        if (effectCallName(context.sourceCode, node, "Schema") !== "is") return;
        const firstArg = unwrapExpression(node.arguments[0]);
        if (firstArg === null) return;
        const primitive = effectMemberName(context.sourceCode, firstArg, "Schema");
        if (primitive === undefined) return;
        const replacement = PRIMITIVE_PREDICATES[primitive];
        if (replacement === undefined) return;
        context.report({
          node,
          messageId: "preferPredicate",
          data: { primitive, replacement },
        });
      },
    };
  },
});
