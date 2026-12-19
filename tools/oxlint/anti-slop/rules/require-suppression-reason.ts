import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

const DIRECTIVE_PATTERN =
  /^\s*\*?\s*(?:(?:oxlint|eslint)-(?:disable|enable)|@ts-(?:expect-error|ignore|nocheck)|@effect-diagnostics)/u;
const TS_DIRECTIVE_PATTERN = /^\s*\*?\s*@ts-(?:expect-error|ignore|nocheck)(?![\w-])(.*)$/su;
const EFFECT_DIRECTIVE_PATTERN = /^\s*\*?\s*@effect-diagnostics/u;
const EMPTY_COMMENT_PATTERN = /^[\s*]*$/u;

export const requireSuppressionReasonRule = defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require `-- <reason>` or an explanatory comment above every lint or TypeScript suppression directive.",
    },
    messages: {
      missingLintReason:
        "Say why: end the directive with `-- <reason>` or put an explanatory comment on the line above.",
      missingTsReason:
        "Say why: write the reason after the directive or in a comment on the line above.",
      effectDiagnosticsDirective:
        "Write this as `oxlint-disable[-next-line] <rule> -- <reason>` so unused suppressions and reasons are checked.",
    },
  },
  createOnce(context) {
    return {
      Program() {
        const { sourceCode } = context;
        const comments = sourceCode.getAllComments();
        const ownLineCommentsByEndLine = new Map<number, ESTree.Comment>();

        for (const comment of comments) {
          const { line, column } = comment.loc.start;
          if ((sourceCode.lines[line - 1] ?? "").slice(0, column).trim() === "") {
            ownLineCommentsByEndLine.set(comment.loc.end.line, comment);
          }
        }

        const explainedAbove = (directive: ESTree.Comment): boolean => {
          let above = ownLineCommentsByEndLine.get(directive.loc.start.line - 1);
          while (
            above !== undefined &&
            (DIRECTIVE_PATTERN.test(above.value) || EMPTY_COMMENT_PATTERN.test(above.value))
          ) {
            above = ownLineCommentsByEndLine.get(above.loc.start.line - 1);
          }
          return above !== undefined;
        };

        for (const directive of sourceCode.getDisableDirectives().directives) {
          if (directive.type === "enable" || directive.justification?.trim()) continue;
          if (explainedAbove(directive.node)) continue;
          context.report({
            loc: directive.node.loc,
            messageId: "missingLintReason",
          });
        }

        for (const comment of comments) {
          if (EFFECT_DIRECTIVE_PATTERN.test(comment.value)) {
            context.report({
              loc: comment.loc,
              messageId: "effectDiagnosticsDirective",
            });
            continue;
          }
          const after = TS_DIRECTIVE_PATTERN.exec(comment.value)?.[1];
          if (after === undefined || after.replace(/^[\s:-]+/u, "").trim() !== "") continue;
          if (explainedAbove(comment)) continue;
          context.report({
            loc: comment.loc,
            messageId: "missingTsReason",
          });
        }
      },
    };
  },
});
