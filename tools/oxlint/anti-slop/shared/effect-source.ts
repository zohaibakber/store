import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { resolveVariable } from "./ast.ts";

export function isGlobalName(
  sourceCode: SourceCode,
  expression: ESTree.Node,
  name: string,
): boolean {
  if (expression.type !== "Identifier" || expression.name !== name) return false;
  if (sourceCode.isGlobalReference(expression)) return true;
  const variable = resolveVariable(sourceCode, expression);
  return variable === null || variable.defs.length === 0;
}

export function isEffectSpecifier(specifier: string): boolean {
  return specifier === "effect" || specifier.startsWith("effect/") || specifier.startsWith("@effect/");
}

export function importsEffect(program: ESTree.Program): boolean {
  return program.body.some(
    (statement) =>
      statement.type === "ImportDeclaration" &&
      typeof statement.source.value === "string" &&
      isEffectSpecifier(statement.source.value) &&
      !isTypeOnlyImport(statement),
  );
}

function isTypeOnlyImport(declaration: ESTree.ImportDeclaration): boolean {
  if (declaration.importKind === "type") return true;
  return (
    declaration.specifiers.length > 0 &&
    declaration.specifiers.every(
      (specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type",
    )
  );
}

export function staticPropertyName(member: ESTree.Node): string | null {
  if (member.type !== "MemberExpression") return null;
  if (!member.computed) return member.property.type === "Identifier" ? member.property.name : null;
  return member.property.type === "Literal" && typeof member.property.value === "string"
    ? member.property.value
    : null;
}

export function isNamespaceMember(
  node: ESTree.Node,
  objectName: string,
  matchesProperty: (name: string) => boolean,
): boolean {
  if (node.type !== "MemberExpression") return false;
  if (node.object.type !== "Identifier" || node.object.name !== objectName) return false;
  const name = staticPropertyName(node);
  return name !== null && matchesProperty(name);
}

export function isEffectCall(
  node: ESTree.CallExpression,
  matchesProperty: (name: string) => boolean,
): boolean {
  return isNamespaceMember(node.callee, "Effect", matchesProperty);
}

export function importedEffectModule(
  sourceCode: SourceCode,
  identifier: ESTree.Node & { readonly name: string },
): string | undefined {
  const variable = resolveVariable(sourceCode, identifier);
  if (variable === null) return undefined;
  for (const def of variable.defs) {
    if (def.type !== "ImportBinding" || def.parent?.type !== "ImportDeclaration") continue;
    const source = def.parent.source.value;
    if (typeof source !== "string" || !isEffectSpecifier(source)) continue;
    if (def.node.type === "ImportNamespaceSpecifier") {
      return source.slice(source.lastIndexOf("/") + 1);
    }
    if (def.node.type === "ImportSpecifier") {
      return def.node.imported.type === "Identifier"
        ? def.node.imported.name
        : def.node.imported.value;
    }
  }
  return undefined;
}

export function effectMemberName(
  sourceCode: SourceCode,
  node: ESTree.Node,
  module: string,
): string | undefined {
  if (node.type !== "MemberExpression" || node.object.type !== "Identifier") return undefined;
  const name = staticPropertyName(node);
  if (name === null) return undefined;
  return importedEffectModule(sourceCode, node.object) === module ? name : undefined;
}

export function effectCallName(
  sourceCode: SourceCode,
  node: ESTree.Node,
  module: string,
): string | undefined {
  return node.type === "CallExpression"
    ? effectMemberName(sourceCode, node.callee, module)
    : undefined;
}

export function isEffectCallResolved(
  sourceCode: SourceCode,
  node: ESTree.CallExpression,
  matchesProperty: (name: string) => boolean,
): boolean {
  const name = effectCallName(sourceCode, node, "Effect");
  return name !== undefined && matchesProperty(name);
}

function isPipeCall(node: ESTree.Node | null | undefined): node is ESTree.CallExpression {
  if (node?.type !== "CallExpression") return false;
  const callee = node.callee;
  return (
    (callee.type === "Identifier" && callee.name === "pipe") ||
    (callee.type === "MemberExpression" && staticPropertyName(callee) === "pipe")
  );
}

export function previousPipeStep(step: ESTree.Node): ESTree.Node | undefined {
  const pipe = step.parent;
  if (!isPipeCall(pipe)) return undefined;
  const index = pipe.arguments.findIndex((argument) => argument === step);
  return index > 0 ? pipe.arguments[index - 1] : undefined;
}

export function laterPipeSteps(node: ESTree.Node): ReadonlyArray<ESTree.Node> {
  const parent = node.parent;
  if (isPipeCall(parent)) {
    const index = parent.arguments.findIndex((argument) => argument === node);
    if (index >= 0) return parent.arguments.slice(index + 1);
  }
  if (parent?.type === "MemberExpression" && parent.object === node && isPipeCall(parent.parent)) {
    return parent.parent.arguments;
  }
  return [];
}
