import { defineRule } from "vite-plus/lint/plugins";

import type { ESTree } from "vite-plus/lint/plugins";

type Problem = "breakpoint" | "radius" | "shadow" | "spacing" | "textSize" | "weight";

const narrowBreakpoint = /^(?:max-|min-)?(?:sm|md|2xl)$/;
const radius = /^rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?:-(.+))?$/;
const allowedRadii = new Set(["none", "sm", "md", "lg", "full"]);
const textSize = /^text-(?:xl|[3-9]xl|\[[\d.].*\])(?:\/.+)?$/;
const weight = /^font-(?:thin|extralight|light|semibold|bold|extrabold|black|\[\d.*\])$/;
const shadow = /^(?:inset-)?shadow(?:-(.+))?$/;
const allowedShadows = new Set(["none", "overlay"]);
const spacing = /^-?(?:[pm][trblxyse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?)$/;
const skippedSteps = new Set(["5", "7", "9", "10"]);

/** Split `lg:hover:p-4` into its variants and utility, ignoring colons inside brackets. */
function splitVariants(token: string): ReadonlyArray<string> {
  const parts: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < token.length; index += 1) {
    const character = token[index];
    if (character === "[" || character === "(") depth += 1;
    else if (character === "]" || character === ")") depth -= 1;
    else if (character === ":" && depth === 0) {
      parts.push(token.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(token.slice(start));
  return parts;
}

function isOffScaleRadius(step: string | undefined): boolean {
  if (step === undefined) return true;
  if (step.startsWith("[")) return /^\[[\d.]/.test(step);
  return !step.startsWith("(") && !allowedRadii.has(step);
}

function problemOf(token: string): Problem | null {
  const parts = splitVariants(token);
  const utility = parts[parts.length - 1]?.replace(/^!|!$/g, "") ?? "";
  if (utility === "") return null;
  if (parts.slice(0, -1).some((variant) => narrowBreakpoint.test(variant))) return "breakpoint";
  const radiusMatch = radius.exec(utility);
  if (radiusMatch !== null) return isOffScaleRadius(radiusMatch[1]) ? "radius" : null;
  if (textSize.test(utility)) return "textSize";
  if (weight.test(utility)) return "weight";
  const shadowMatch = shadow.exec(utility);
  if (shadowMatch !== null) return allowedShadows.has(shadowMatch[1] ?? "") ? null : "shadow";
  const step = spacing.exec(utility)?.[1];
  if (step === undefined) return null;
  const isHalf = step.includes(".") && step !== "0.5";
  return isHalf || skippedSteps.has(step) ? "spacing" : null;
}

/** Keep Tailwind classes on the desktop design system's closed scales. */
export const noOffScaleClassesRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Tailwind classes outside the desktop design system's scales; see apps/desktop/DESIGN.md.",
    },
    messages: {
      breakpoint:
        "`{{token}}` uses a breakpoint the app does not have. The window is never narrower than 800px; use `lg:` or `xl:`.",
      radius:
        "`{{token}}` is off the radius scale. Use `rounded-sm` for small parts, `rounded-md` for controls, `rounded-lg` for surfaces.",
      shadow:
        "`{{token}}` is not a design-system shadow. Only overlays have one, `shadow-overlay`; separate everything else with a border.",
      spacing:
        "`{{token}}` is off the spacing scale. Use 0.5, 1, 2, 3, 4, 6, 8 or 12.",
      textSize:
        "`{{token}}` is off the type scale. Use `text-xs`, `text-sm`, `text-base`, `text-lg` or `text-2xl`.",
      weight: "`{{token}}` is off the type scale. Use `font-normal` or `font-medium`.",
    },
  },
  createOnce(context) {
    const check = (node: ESTree.Node, text: string) => {
      for (const token of text.split(/\s+/)) {
        const messageId = problemOf(token);
        if (messageId !== null) context.report({ node, messageId, data: { token } });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
});
