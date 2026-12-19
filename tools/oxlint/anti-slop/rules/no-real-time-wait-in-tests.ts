import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

import { propertyKeyName, unwrapExpression } from "../shared/ast.ts";
import { effectMemberName } from "../shared/effect-source.ts";

const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const TEST_CLOCK_DRIVERS = new Set(["adjust", "setTime"]);
const TIMER_PROMISES_MODULES = new Set(["node:timers/promises", "timers/promises"]);
const TIMER_FUNCTIONS = new Set(["setTimeout", "setInterval", "setImmediate"]);
const SCHEDULE_WAITS = new Set(["spaced", "fixed", "exponential"]);
const TESTER_ROOTS = new Set(["it", "test"]);
const FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"]);
const LOOPS = new Set([
  "DoWhileStatement",
  "ForInStatement",
  "ForOfStatement",
  "ForStatement",
  "WhileStatement",
]);

type Tester = "effect" | "live" | "plain";

interface CalleeChain {
  readonly root: string;
  readonly members: ReadonlyArray<string>;
  readonly calls: ReadonlyArray<ESTree.CallExpression>;
}

function isIdentifier(node: unknown, name: string): boolean {
  const expression = unwrapExpression(node);
  return expression !== null && expression.type === "Identifier" && expression.name === name;
}

function calleeChain(callee: unknown): CalleeChain | null {
  const members: Array<string> = [];
  const calls: Array<ESTree.CallExpression> = [];
  let current = unwrapExpression(callee);
  while (current !== null) {
    if (current.type === "Identifier") {
      return { root: current.name, members: members.toReversed(), calls };
    }
    if (current.type === "CallExpression") {
      calls.push(current);
      current = unwrapExpression(current.callee);
      continue;
    }
    if (current.type === "MemberExpression") {
      const name = propertyKeyName(current.property);
      if (name === null) return null;
      members.push(name);
      current = unwrapExpression(current.object);
      continue;
    }
    return null;
  }
  return null;
}

function isLayerBlock(chain: CalleeChain): boolean {
  return chain.root === "layer" || (TESTER_ROOTS.has(chain.root) && chain.members.includes("layer"));
}

function testerKind(chain: CalleeChain): Tester | null {
  if (!TESTER_ROOTS.has(chain.root) || chain.members.includes("layer")) return null;
  if (chain.members.includes("live") || chain.members.includes("scopedLive")) return "live";
  if (chain.members.includes("effect") || chain.members.includes("scoped")) return "effect";
  return "plain";
}

function excludesTestServices(chain: CalleeChain): boolean {
  return chain.calls.some((call) =>
    call.arguments.some((argument) => {
      const expression = unwrapExpression(argument);
      if (expression === null || expression.type !== "ObjectExpression") return false;
      return expression.properties.some((property) => {
        if (property.type !== "Property") return false;
        const key = propertyKeyName(property.key);
        const value = unwrapExpression(property.value);
        return (
          key === "excludeTestServices" &&
          value !== null &&
          value.type === "Literal" &&
          value.value === true
        );
      });
    }),
  );
}

function enclosingTester(node: ESTree.Node): Tester | null {
  let child: ESTree.Node = node;
  let current = node.parent;
  let tester: Tester | null = null;
  while (current !== null && current !== undefined) {
    if (
      current.type === "CallExpression" &&
      current.arguments.some((argument) => argument === child)
    ) {
      const chain = calleeChain(current.callee);
      if (chain !== null) {
        if (tester === null) {
          tester = testerKind(chain);
          if (tester !== null && tester !== "effect") return tester;
        } else if (isLayerBlock(chain) && excludesTestServices(chain)) {
          return "live";
        }
      }
    }
    child = current;
    current = current.parent;
  }
  return tester;
}

function memberCallName(callee: unknown): readonly [string, string] | null {
  const expression = unwrapExpression(callee);
  if (expression === null || expression.type !== "MemberExpression") return null;
  const object = unwrapExpression(expression.object);
  const property = propertyKeyName(expression.property);
  if (property === null || object === null || object.type !== "Identifier") return null;
  return [object.name, property];
}

function isPollingLoopStep(node: ESTree.Node): boolean {
  let statement: ESTree.Node | null | undefined = node.parent;
  while (statement !== null && statement !== undefined && statement.type !== "ExpressionStatement") {
    if (FUNCTIONS.has(statement.type)) return false;
    statement = statement.parent;
  }
  const block = statement?.parent;
  if (block === null || block === undefined) return false;
  if (LOOPS.has(block.type)) return true;
  return block.type === "BlockStatement" && block.parent !== null && LOOPS.has(block.parent.type);
}

function isPromiseExecutor(fn: ESTree.Node): boolean {
  const parent = fn.parent;
  return (
    parent?.type === "NewExpression" &&
    parent.arguments[0] === fn &&
    isIdentifier(parent.callee, "Promise")
  );
}

function isInsidePromiseExecutor(node: ESTree.Node): boolean {
  let current = node.parent;
  while (current !== null && current !== undefined) {
    if (FUNCTIONS.has(current.type)) return isPromiseExecutor(current);
    current = current.parent;
  }
  return false;
}

type DeferredReport = {
  readonly node: ESTree.Node;
  readonly messageId: "realClock" | "undrivenTestClock";
};

export const noRealTimeWaitInTestsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow wall-clock sleeps (`new Promise((r) => setTimeout(r, ...))`, `timers/promises`, or real-clock `Effect.sleep`) in tests; await the milestone or drive `TestClock` instead.",
    },
    messages: {
      realClock:
        "Real-clock wait in a test. Await the `Deferred`/`Queue`/event that marks the milestone, or run under `it.effect` and `TestClock.adjust`. `it.live` is for subprocess/network fixtures, not for sleeping.",
      mixedClock:
        "Real-clock wait in an `it.effect` test: `setTimeout` is wall-clock while `Effect.sleep` runs on `TestClock`; they never meet. Await the milestone or drive `TestClock.adjust`.",
      undrivenTestClock:
        "Sleeps on `TestClock` never fire without `TestClock.adjust`; this test can only time out.",
    },
  },
  createOnce(context) {
    let drivesTestClock = false;
    const untilDrivenReports: Array<DeferredReport> = [];
    const timerPromiseLocals = new Set<string>();
    const timerPromiseNamespaces = new Set<string>();

    const isTimerPromiseCall = (callee: unknown): boolean => {
      const expression = unwrapExpression(callee);
      if (expression === null) return false;
      if (expression.type === "Identifier") return timerPromiseLocals.has(expression.name);
      const member = memberCallName(callee);
      return member !== null && timerPromiseNamespaces.has(member[0]) && TIMER_FUNCTIONS.has(member[1]);
    };

    const isCallbackTimer = (callee: unknown): boolean => {
      const expression = unwrapExpression(callee);
      return (
        expression !== null &&
        expression.type === "Identifier" &&
        TIMER_FUNCTIONS.has(expression.name) &&
        !timerPromiseLocals.has(expression.name)
      );
    };

    return {
      before() {
        drivesTestClock = false;
        untilDrivenReports.length = 0;
        timerPromiseLocals.clear();
        timerPromiseNamespaces.clear();
        return TEST_FILE_PATTERN.test(context.filename);
      },
      ImportDeclaration(node) {
        if (typeof node.source.value !== "string" || !TIMER_PROMISES_MODULES.has(node.source.value)) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportNamespaceSpecifier") {
            timerPromiseNamespaces.add(specifier.local.name);
          } else if (specifier.type === "ImportSpecifier") {
            const imported = propertyKeyName(specifier.imported);
            if (imported !== null && TIMER_FUNCTIONS.has(imported)) {
              timerPromiseLocals.add(specifier.local.name);
            }
          }
        }
      },
      CallExpression(node) {
        if (
          isTimerPromiseCall(node.callee) ||
          (isCallbackTimer(node.callee) && isInsidePromiseExecutor(node))
        ) {
          const tester = enclosingTester(node);
          context.report({
            node: node.callee,
            messageId: tester === "effect" ? "mixedClock" : "realClock",
          });
          return;
        }

        const { sourceCode } = context;
        const unwrappedCallee = unwrapExpression(node.callee);
        const testClockMethod =
          unwrappedCallee !== null ? effectMemberName(sourceCode, unwrappedCallee, "TestClock") : undefined;
        const effectMethod =
          unwrappedCallee !== null ? effectMemberName(sourceCode, unwrappedCallee, "Effect") : undefined;
        const scheduleMethod =
          unwrappedCallee !== null ? effectMemberName(sourceCode, unwrappedCallee, "Schedule") : undefined;

        const fallback = memberCallName(node.callee);
        const clockOp = testClockMethod ?? (fallback?.[0] === "TestClock" ? fallback[1] : undefined);
        if (clockOp !== undefined && TEST_CLOCK_DRIVERS.has(clockOp)) {
          drivesTestClock = true;
          return;
        }

        const effOp = effectMethod ?? (fallback?.[0] === "Effect" ? fallback[1] : undefined);
        const schedOp = scheduleMethod ?? (fallback?.[0] === "Schedule" ? fallback[1] : undefined);
        const isSleep = effOp === "sleep";
        const isWait =
          isSleep || effOp === "delay" || (schedOp !== undefined && SCHEDULE_WAITS.has(schedOp));
        if (!isWait) return;

        const tester = enclosingTester(node);
        if (tester === null) {
          if (isPollingLoopStep(node)) {
            context.report({ node: node.callee, messageId: "realClock" });
          } else {
            untilDrivenReports.push({ node: node.callee, messageId: "realClock" });
          }
          return;
        }
        if (tester !== "effect") {
          context.report({ node: node.callee, messageId: "realClock" });
        } else if (isSleep) {
          untilDrivenReports.push({ node: node.callee, messageId: "undrivenTestClock" });
        }
      },
      "Program:exit"() {
        if (drivesTestClock) return;
        for (const report of untilDrivenReports) {
          context.report(report);
        }
      },
    };
  },
});
