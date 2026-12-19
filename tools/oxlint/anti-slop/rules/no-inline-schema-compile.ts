import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { propertyKeyName, resolveVariable, unwrapExpression } from "../shared/ast.ts";
import { importedEffectModule } from "../shared/effect-source.ts";

const COMPILER_METHODS = new Set([
  "is",
  "asserts",
  "decodeEffect",
  "decodeExit",
  "decodeOption",
  "decodePromise",
  "decodeResult",
  "decodeSync",
  "decodeUnknownEffect",
  "decodeUnknownExit",
  "decodeUnknownOption",
  "decodeUnknownPromise",
  "decodeUnknownResult",
  "decodeUnknownSync",
  "encodeEffect",
  "encodeExit",
  "encodeOption",
  "encodePromise",
  "encodeResult",
  "encodeSync",
  "encodeUnknownEffect",
  "encodeUnknownExit",
  "encodeUnknownOption",
  "encodeUnknownPromise",
  "encodeUnknownResult",
  "encodeUnknownSync",
]);

type IsSchemaNamespace = (identifier: ESTree.Node & { readonly name: string }) => boolean;

function isParameterBinding(
  sourceCode: SourceCode,
  identifier: ESTree.Node & { readonly name: string },
): boolean {
  const variable = resolveVariable(sourceCode, identifier);
  return variable !== null && variable.defs.some((def) => def.type === "Parameter");
}

function rootIdentifier(
  node: ESTree.Node,
): (ESTree.Node & { readonly name: string }) | null {
  let current: ESTree.Node | null = unwrapExpression(node);
  while (current !== null && current.type === "MemberExpression") {
    current = unwrapExpression(current.object);
  }
  return current !== null && current.type === "Identifier" ? current : null;
}

function getSchemaCompilerMethod(
  callee: unknown,
  isSchemaNamespace: IsSchemaNamespace,
): string | null {
  const expression = unwrapExpression(callee);
  if (expression === null || expression.type !== "MemberExpression") return null;

  const object = unwrapExpression(expression.object);
  if (object === null || object.type !== "Identifier") return null;
  if (!isSchemaNamespace(object)) return null;

  const method = propertyKeyName(expression.property);
  return method !== null && COMPILER_METHODS.has(method) ? method : null;
}

function isStaticSchemaReference(sourceCode: SourceCode, node: unknown): boolean {
  const expression = unwrapExpression(node);
  if (expression === null) return false;

  if (expression.type === "Identifier") {
    const firstChar = expression.name[0];
    if (firstChar === undefined || firstChar < "A" || firstChar > "Z") return false;
    return !isParameterBinding(sourceCode, expression);
  }

  if (expression.type === "MemberExpression") {
    const root = rootIdentifier(expression);
    return root === null || !isParameterBinding(sourceCode, root);
  }

  return false;
}

function isNestedStaticSchemaCall(
  sourceCode: SourceCode,
  node: unknown,
  isSchemaNamespace: IsSchemaNamespace,
): boolean {
  const expression = unwrapExpression(node);
  if (expression === null || expression.type !== "CallExpression") return false;

  const callee = unwrapExpression(expression.callee);
  if (callee === null || callee.type !== "MemberExpression") return false;

  const object = unwrapExpression(callee.object);
  if (object === null || object.type !== "Identifier") return false;
  if (!isSchemaNamespace(object)) return false;

  const method = propertyKeyName(callee.property);
  if (method === "fromJsonString") {
    const firstArg = expression.arguments[0];
    return (
      isStaticSchemaReference(sourceCode, firstArg) ||
      isNestedStaticSchemaCall(sourceCode, firstArg, isSchemaNamespace)
    );
  }

  return true;
}

function isImmediatelyInvoked(node: ESTree.CallExpression): boolean {
  let current: ESTree.Node = node;
  let parent = current.parent;
  while (
    parent !== null &&
    parent !== undefined &&
    (parent.type === "ParenthesizedExpression" ||
      parent.type === "TSAsExpression" ||
      parent.type === "TSTypeAssertion" ||
      parent.type === "TSNonNullExpression" ||
      parent.type === "ChainExpression")
  ) {
    current = parent;
    parent = parent.parent;
  }
  return parent?.type === "CallExpression" && parent.callee === current;
}

export const noInlineSchemaCompileRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow immediately invoked Schema decoder/encoder/guard compiler calls for static schemas inside function bodies; hoist them to module scope.",
    },
    messages: {
      inlineSchema:
        "Hoist `Schema.{{method}}(...)` to module scope: both the inline schema literal and the compiled function are rebuilt on every call. Move the compiled function to a module-level const.",
      inlineCompile:
        "Hoist `Schema.{{method}}(...)` to module scope: the compiled function is rebuilt on every call. Move it to a module-level const.",
    },
  },
  createOnce(context) {
    let functionDepth = 0;

    const isSchemaNamespace: IsSchemaNamespace = (identifier) => {
      const resolved = importedEffectModule(context.sourceCode, identifier);
      if (resolved !== undefined) return resolved === "Schema";
      return identifier.name === "Schema" && resolveVariable(context.sourceCode, identifier) === null;
    };

    const enterFunction = () => {
      functionDepth++;
    };
    const exitFunction = () => {
      functionDepth--;
    };

    return {
      before() {
        functionDepth = 0;
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitFunction,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitFunction,
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitFunction,
      CallExpression(node) {
        if (functionDepth === 0) return;

        const method = getSchemaCompilerMethod(node.callee, isSchemaNamespace);
        if (method === null) return;
        if (!isImmediatelyInvoked(node)) return;

        const firstArg = node.arguments[0];
        if (firstArg === undefined || firstArg.type === "SpreadElement") return;

        const high = isNestedStaticSchemaCall(context.sourceCode, firstArg, isSchemaNamespace);
        if (!high && !isStaticSchemaReference(context.sourceCode, firstArg)) return;

        context.report({
          node: node.callee,
          messageId: high ? "inlineSchema" : "inlineCompile",
          data: { method },
        });
      },
    };
  },
});
