import { defineRule } from "vite-plus/lint/plugins";

import { effectCallName } from "../shared/effect-source.ts";

const PLAIN_READERS = new Set(["String", "string", "NonEmptyString", "nonEmptyString"]);
const SECRET_NAME = /(?:TOKEN|SECRET|PASSWORD|PASSPHRASE|API_KEY|PRIVATE_KEY|SIGNING_KEY|CREDENTIALS?)$/i;

export const preferRedactedConfigRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require secret-named configuration keys to be read with `Config.Redacted` instead of plain string readers.",
    },
    messages: {
      preferRedacted:
        '`{{name}}` looks like a secret. Read it with `Config.Redacted("{{name}}")` so it stays out of logs and errors.',
    },
  },
  createOnce(context) {
    return {
      CallExpression(node) {
        const reader = effectCallName(context.sourceCode, node, "Config");
        if (reader === undefined || !PLAIN_READERS.has(reader)) return;
        const [name] = node.arguments;
        if (name?.type !== "Literal" || typeof name.value !== "string") return;
        if (!SECRET_NAME.test(name.value)) return;
        context.report({
          node,
          messageId: "preferRedacted",
          data: { name: name.value },
        });
      },
    };
  },
});
