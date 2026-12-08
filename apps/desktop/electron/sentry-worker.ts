import * as Sentry from "@sentry/effect/server";
import * as Layer from "effect/Layer";

import { sentryOptions } from "./sentry-options";

/**
 * Share of worker traces sent to Sentry. The replica and analytics workers run
 * the sale, sync and insights paths, so their Effect spans explain where time
 * went; span names carry no catalog data.
 */
const TRACE_SAMPLE_RATE = 0.1;

const safeStatus = (status: string | undefined) =>
  status === undefined || status === "ok" ? status : "internal_error";

/** A failed span's status is the raw error message; keep only that it failed. */
const scrubSpan = <S extends { readonly status?: string | undefined }>(span: S): S => ({
  ...span,
  status: safeStatus(span.status),
});

const scrubTransaction = <
  T extends { readonly contexts?: { readonly trace?: { readonly status?: string } } },
>(
  transaction: T,
): T =>
  transaction.contexts?.trace === undefined
    ? transaction
    : {
        ...transaction,
        contexts: {
          ...transaction.contexts,
          trace: {
            ...transaction.contexts.trace,
            status: safeStatus(transaction.contexts.trace.status),
          },
        },
      };

export const layerWorkerSentry = Layer.suspend(() => {
  const options = sentryOptions();
  if (!options) return Layer.empty;
  return Layer.merge(
    Sentry.layer({
      ...options,
      tracesSampleRate: TRACE_SAMPLE_RATE,
      beforeSendSpan: scrubSpan,
      beforeSendTransaction: scrubTransaction,
      integrations: (defaults) =>
        defaults.filter((integration) => integration.name !== "ProcessSession"),
    }),
    Sentry.layerTracer,
  );
});
