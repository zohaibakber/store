import { captureException, init } from "@sentry/electron/main";
import * as Cause from "effect/Cause";

import { sentryOptions } from "./sentry-options";

interface DesktopErrorContext {
  readonly op: string;
}

const unusedIntegrations = new Set([
  "MainProcessSession",
  "RendererEventLoopBlock",
  ...(process.platform === "linux" ? ["SentryMinidump"] : []),
]);

export const initDesktopSentry = () => {
  const options = sentryOptions();
  if (!options) return;
  init({
    ...options,
    integrations: (defaults) =>
      defaults.filter((integration) => !unusedIntegrations.has(integration.name)),
  });
};

export const reportDesktopError = (cause: Cause.Cause<unknown>, context: DesktopErrorContext) => {
  console.error(Cause.pretty(cause), context);
  for (const reason of cause.reasons) {
    if (Cause.isInterruptReason(reason)) continue;
    const error = Cause.isFailReason(reason) ? reason.error : reason.defect;
    captureException(error, { tags: { op: context.op } });
  }
};
