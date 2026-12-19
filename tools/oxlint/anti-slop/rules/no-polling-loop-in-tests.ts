import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree, SourceCode } from "vite-plus/lint/plugins";

import { isAstNode, propertyKeyName, unwrapExpression } from "../shared/ast.ts";
import { effectCallName, effectMemberName } from "../shared/effect-source.ts";

const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);
const COUNTER_OPERATORS = new Set(["<", "<=", ">", ">="]);
const TIMERS = new Set(["setImmediate", "setTimeout"]);

type LoopNode = ESTree.ForStatement | ESTree.WhileStatement | ESTree.DoWhileStatement;

function someDescendant(node: unknown, match: (node: ESTree.Node) => boolean): boolean {
  if (Array.isArray(node)) return node.some((child) => someDescendant(child, match));
  if (!isAstNode(node)) return false;
  if (match(node)) return true;
  if (FUNCTIONS.has(node.type)) return false;
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    if (someDescendant(value, match)) return true;
  }
  return false;
}

function isIdentifier(node: unknown, name: string): boolean {
  const expression = unwrapExpression(node);
  return expression !== null && expression.type === "Identifier" && expression.name === name;
}

function isMember(node: unknown, objectName: string, propertyName: string): boolean {
  const expression = unwrapExpression(node);
  if (expression === null || expression.type !== "MemberExpression") return false;
  const object = unwrapExpression(expression.object);
  const property = propertyKeyName(expression.property);
  return object !== null && object.type === "Identifier" && object.name === objectName && property === propertyName;
}

function isTimerReference(node: unknown): boolean {
  const expression = unwrapExpression(node);
  return expression !== null && expression.type === "Identifier" && TIMERS.has(expression.name);
}

function isTickPromise(node: unknown): boolean {
  const expression = unwrapExpression(node);
  if (expression === null) return false;
  if (expression.type === "CallExpression") return isMember(expression.callee, "Promise", "resolve");
  if (expression.type !== "NewExpression" || !isIdentifier(expression.callee, "Promise")) {
    return false;
  }
  const [executor] = expression.arguments;
  if (isTimerReference(executor)) return true;
  if (!isAstNode(executor) || !FUNCTIONS.has(executor.type)) return false;
  return someDescendant(
    (executor as ESTree.ArrowFunctionExpression | ESTree.Function).body,
    (child) => child.type === "CallExpression" && isTimerReference(child.callee),
  );
}

function thunkReturnsTick(node: unknown): boolean {
  if (!isAstNode(node) || node.type !== "ArrowFunctionExpression") return false;
  const { body } = node;
  if (body.type !== "BlockStatement") return isTickPromise(body);
  const last = body.body.at(-1);
  return last?.type === "ReturnStatement" && isTickPromise(last.argument);
}

function isWait(sourceCode: SourceCode, node: ESTree.Node): boolean {
  if (node.type === "MemberExpression") {
    return (
      effectMemberName(sourceCode, node, "Effect") === "yieldNow" ||
      isMember(node, "Effect", "yieldNow")
    );
  }
  if (node.type === "AwaitExpression") return isTickPromise(node.argument);
  if (node.type === "NewExpression") return isTickPromise(node);
  if (node.type !== "CallExpression") return false;
  if (
    effectCallName(sourceCode, node, "Effect") === "sleep" ||
    isMember(node.callee, "Effect", "sleep")
  ) {
    return true;
  }
  if (isTimerReference(node.callee)) return true;
  if (
    effectCallName(sourceCode, node, "Effect") === "promise" ||
    isMember(node.callee, "Effect", "promise")
  ) {
    return thunkReturnsTick(node.arguments[0]);
  }
  return false;
}

function hasConditionalExit(body: ESTree.Node): boolean {
  return someDescendant(
    body,
    (node) =>
      node.type === "IfStatement" &&
      someDescendant(
        [node.consequent, node.alternate],
        (child) =>
          child.type === "ReturnStatement" ||
          child.type === "BreakStatement" ||
          child.type === "ThrowStatement",
      ),
  );
}

function isNumericBound(node: unknown): boolean {
  const expression = unwrapExpression(node);
  if (expression === null) return false;
  return (
    expression.type === "Identifier" ||
    (expression.type === "Literal" && typeof expression.value === "number")
  );
}

function updatesCounter(node: unknown, name: string): boolean {
  return someDescendant(
    node,
    (child) =>
      (child.type === "UpdateExpression" && isIdentifier(child.argument, name)) ||
      (child.type === "AssignmentExpression" &&
        (child.operator === "+=" || child.operator === "-=") &&
        isIdentifier(child.left, name)),
  );
}

function isCounterTest(loop: LoopNode): boolean {
  if (loop.test === null || loop.test === undefined) return false;
  const expression = unwrapExpression(loop.test);
  if (expression === null || expression.type !== "BinaryExpression") return false;
  if (!COUNTER_OPERATORS.has(expression.operator)) return false;
  const { left, right } = expression;
  const advances = [loop.body, loop.type === "ForStatement" ? loop.update : null];
  return [
    [left, right],
    [right, left],
  ].some(([counter, bound]) => {
    const name = unwrapExpression(counter);
    return (
      name !== null &&
      name.type === "Identifier" &&
      isNumericBound(bound) &&
      updatesCounter(advances, name.name)
    );
  });
}

function isTrueLiteral(test: ESTree.Expression): boolean {
  const expression = unwrapExpression(test);
  return expression !== null && expression.type === "Literal" && expression.value === true;
}

function hasPredicateExit(loop: LoopNode): boolean {
  return (
    hasConditionalExit(loop.body) ||
    (loop.test !== null &&
      loop.test !== undefined &&
      !isTrueLiteral(loop.test) &&
      !isCounterTest(loop))
  );
}

export const noPollingLoopInTestsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow loops in tests that spin on `Effect.yieldNow`, `Effect.sleep`, or timer ticks until a predicate holds; await the milestone instead.",
    },
    messages: {
      pollingLoop:
        "Polling loop in a test. Spinning on `yieldNow`/`sleep`/`setTimeout` is scheduler- and load-dependent. Await the `Deferred`, `Queue.take`, `Stream` element, or event that marks the milestone.",
    },
  },
  createOnce(context) {
    const check = (loop: LoopNode) => {
      if (!someDescendant(loop.body, (node) => isWait(context.sourceCode, node))) return;
      if (!hasPredicateExit(loop)) return;
      context.report({ node: loop, messageId: "pollingLoop" });
    };

    return {
      before() {
        return TEST_FILE_PATTERN.test(context.filename);
      },
      ForStatement: check,
      WhileStatement: check,
      DoWhileStatement: check,
    };
  },
});
