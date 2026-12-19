import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

import { propertyKeyName, unwrapExpression } from "../shared/ast.ts";

const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const LIVE_TEST_FILE_PATTERN = /\.live\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const TEST_FUNCTIONS = new Set(["describe", "it", "suite", "test"]);
const HOOK_FUNCTIONS = new Set(["afterAll", "afterEach", "beforeAll", "beforeEach"]);
const FOCUS_OR_SKIP_MODIFIERS = new Set(["only", "skip", "todo"]);
const FOCUS_OR_SKIP_FUNCTIONS = new Set(["fdescribe", "fit", "xdescribe", "xit", "xtest"]);
const TIMEOUT_OPTIONS = new Set(["retry", "timeout"]);
const SET_CONFIG_OPTIONS = new Set(["hookTimeout", "retry", "testTimeout"]);
const QUARANTINE_PATTERN =
  /quarantine:\s*#\d+|https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/\d+/u;

function chainRoot(node: unknown): string | null {
  const expression = unwrapExpression(node);
  if (expression === null) return null;
  if (expression.type === "Identifier") return expression.name;
  if (expression.type === "MemberExpression") return chainRoot(expression.object);
  if (expression.type === "CallExpression") return chainRoot(expression.callee);
  return null;
}

function isTestChain(node: unknown): boolean {
  const root = chainRoot(node);
  return root !== null && TEST_FUNCTIONS.has(root);
}

function hasEnabledOption(node: unknown, names: ReadonlySet<string>): boolean {
  const expression = unwrapExpression(node);
  if (expression === null || expression.type !== "ObjectExpression") return false;
  return expression.properties.some((property) => {
    if (property.type !== "Property") return false;
    const name = propertyKeyName(property.key);
    if (name === null || !names.has(name)) return false;
    const value = unwrapExpression(property.value);
    return value !== null && value.type === "Literal" && value.value === true;
  });
}

function hasOption(node: unknown, names: ReadonlySet<string>): boolean {
  const expression = unwrapExpression(node);
  if (expression === null || expression.type !== "ObjectExpression") return false;
  return expression.properties.some((property) => {
    if (property.type !== "Property") return false;
    const name = propertyKeyName(property.key);
    return name !== null && names.has(name);
  });
}

function isNumericLiteral(node: unknown): boolean {
  const expression = unwrapExpression(node);
  return expression !== null && expression.type === "Literal" && typeof expression.value === "number";
}

function isStringLiteral(node: unknown): boolean {
  const expression = unwrapExpression(node);
  return expression !== null && expression.type === "Literal" && typeof expression.value === "string";
}

function enclosingStatement(node: ESTree.Node): ESTree.Node {
  let current: ESTree.Node = node;
  while (current.parent !== null && current.parent !== undefined && !/(?:Statement|Declaration)$/u.test(current.type)) {
    current = current.parent;
  }
  return current;
}

export const noTestTimeoutOrUnreasonedSkipRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow per-test timeout and retry overrides, and require a tracking issue comment above skipped or focused tests.",
    },
    messages: {
      timeoutOverride:
        "Per-test timeouts and retries hide waits that should be event-driven; the project timeout is the ceiling. Remove the override and await the milestone.",
      unreasonedSkip:
        "A skipped or focused test needs a tracking issue in the comment above it: `// quarantine: #1234 <why>`.",
    },
  },
  createOnce(context) {
    let checkTimeouts = true;

    const reportUnlessQuarantined = (node: ESTree.Node) => {
      const comments = context.sourceCode.getCommentsBefore(enclosingStatement(node));
      if (comments.some((comment) => QUARANTINE_PATTERN.test(comment.value))) return;
      context.report({ node, messageId: "unreasonedSkip" });
    };

    return {
      before() {
        checkTimeouts = !LIVE_TEST_FILE_PATTERN.test(context.filename);
        return TEST_FILE_PATTERN.test(context.filename);
      },
      CallExpression(node) {
        const callee = unwrapExpression(node.callee);
        if (callee === null) return;

        if (
          callee.type === "MemberExpression" &&
          chainRoot(callee.object) === "vi" &&
          propertyKeyName(callee.property) === "setConfig"
        ) {
          if (checkTimeouts && hasOption(node.arguments[0], SET_CONFIG_OPTIONS)) {
            context.report({ node, messageId: "timeoutOverride" });
          }
          return;
        }

        if (callee.type === "Identifier" && HOOK_FUNCTIONS.has(callee.name)) {
          if (checkTimeouts && isNumericLiteral(node.arguments[1])) {
            context.report({ node, messageId: "timeoutOverride" });
          }
          return;
        }

        if (!isTestChain(callee)) return;
        const [, second, third] = node.arguments;
        if (
          checkTimeouts &&
          (isNumericLiteral(third) ||
            hasOption(third, TIMEOUT_OPTIONS) ||
            hasOption(second, TIMEOUT_OPTIONS))
        ) {
          context.report({ node, messageId: "timeoutOverride" });
        }
        if (
          hasEnabledOption(second, FOCUS_OR_SKIP_MODIFIERS) ||
          hasEnabledOption(third, FOCUS_OR_SKIP_MODIFIERS)
        ) {
          reportUnlessQuarantined(node);
        }
      },
      Identifier(node) {
        if (!FOCUS_OR_SKIP_FUNCTIONS.has(node.name)) return;
        const parent = node.parent;
        if (parent?.type !== "CallExpression" || parent.callee !== node) return;
        reportUnlessQuarantined(node);
      },
      MemberExpression(node) {
        const property = propertyKeyName(node.property);
        if (property === null || !FOCUS_OR_SKIP_MODIFIERS.has(property)) return;
        if (node.computed && !isStringLiteral(node.property)) return;
        if (!isTestChain(node.object)) return;
        reportUnlessQuarantined(node);
      },
    };
  },
});
