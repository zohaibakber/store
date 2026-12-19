import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

import { propertyKeyName } from "../shared/ast.ts";
import { staticPropertyName } from "../shared/effect-source.ts";

const policyMethods = new Set(["workspace", "workspaces", "admit", "inventoryScope"]);
const policyReceivers = new Set(["access", "hostAccess"]);

type FunctionNode = ESTree.ArrowFunctionExpression | ESTree.Function;

function isPolicyReceiver(node: ESTree.Node): boolean {
  if (node.type === "Identifier") return policyReceivers.has(node.name);
  const property = staticPropertyName(node);
  return property !== null && policyReceivers.has(property);
}

function functionName(node: FunctionNode): string | null {
  if (node.type !== "ArrowFunctionExpression" && node.id !== null && node.id !== undefined) {
    return node.id.name;
  }
  const parent = node.parent;
  if (parent?.type === "VariableDeclarator" && parent.id.type === "Identifier") {
    return parent.id.name;
  }
  if (parent?.type === "Property" && parent.value === node) {
    return propertyKeyName(parent.key);
  }
  return null;
}

function isRenderName(name: string | null): boolean {
  return name !== null && (name === "view" || /^[A-Z]/.test(name));
}

/** Ban calling HostAccessPolicy methods inside Effect UI `view` functions or render helpers. */
export const noHostPolicyCallInComponentRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow HostAccessPolicy method calls inside Effect UI `view` functions or render helpers; derive workspace policy in session state or commands instead.",
    },
    messages: {
      renderCall:
        "`access.{{method}}` reads the device workspace record and is not pure render work. Derive it in `WorkspaceSession` / `SessionProvider`, `update`, or a `Command` rather than inside a `view` or render helper.",
    },
  },
  createOnce(context) {
    const stack: Array<boolean> = [];
    const enter = (node: FunctionNode) => {
      stack.push(isRenderName(functionName(node)));
    };
    const exit = () => {
      stack.pop();
    };
    return {
      before() {
        stack.length = 0;
      },
      FunctionDeclaration: enter,
      "FunctionDeclaration:exit": exit,
      FunctionExpression: enter,
      "FunctionExpression:exit": exit,
      ArrowFunctionExpression: enter,
      "ArrowFunctionExpression:exit": exit,
      CallExpression(node) {
        if (stack[stack.length - 1] !== true) return;
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        const method = staticPropertyName(callee);
        if (method === null || !policyMethods.has(method)) return;
        if (!isPolicyReceiver(callee.object)) return;
        context.report({ node, messageId: "renderCall", data: { method } });
      },
    };
  },
});
