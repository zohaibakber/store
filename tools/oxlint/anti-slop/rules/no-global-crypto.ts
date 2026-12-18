import { defineRule } from "vite-plus/lint/plugins";

import { importsEffect, isGlobalName, staticPropertyName } from "../shared/effect-source.ts";

/** Ban the global crypto object in Effect files; the effect/crypto services are the seam. */
export const noGlobalCryptoRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow the global crypto object in files that import effect; use the effect/crypto services so tests can replace them.",
    },
    messages: {
      crypto:
        "Use the effect/crypto services (`SecureRandom`, `Digest`, `Mac`, `Aead`, `Kdf`) instead of the global `crypto`, so randomness and hashing stay replaceable.",
    },
  },
  createOnce(context) {
    return {
      before() {
        return importsEffect(context.sourceCode.ast);
      },
      MemberExpression(node) {
        if (isGlobalName(context.sourceCode, node.object, "crypto")) {
          context.report({ node, messageId: "crypto" });
          return;
        }
        if (isGlobalName(context.sourceCode, node.object, "globalThis") && staticPropertyName(node) === "crypto") {
          context.report({ node, messageId: "crypto" });
        }
      },
    };
  },
});
