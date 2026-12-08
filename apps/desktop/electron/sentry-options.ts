import { failureLabel } from "@store/contracts/diagnostics";

interface ScrubbableEvent {
  readonly exception?: { readonly values?: ReadonlyArray<{ readonly value?: string }> };
  readonly extra?: unknown;
}

interface ScrubbableBreadcrumb {
  readonly category?: string;
}

/**
 * Error messages and extras can carry catalog rows, SQL or tokens, so only the
 * failure's label leaves the device; types and stack frames stay for grouping.
 */
const scrubEvent = <E extends ScrubbableEvent>(
  event: E,
  hint: { readonly originalException?: unknown },
): E => {
  const value = failureLabel(hint.originalException);
  return {
    ...event,
    extra: undefined,
    exception: event.exception && {
      ...event.exception,
      values: event.exception.values?.map((entry) => ({ ...entry, value })),
    },
  };
};

const dropConsoleBreadcrumb = <B extends ScrubbableBreadcrumb>(breadcrumb: B): B | null =>
  breadcrumb.category === "console" ? null : breadcrumb;

export const sentryOptions = () => {
  if (!__SENTRY_DSN__) return undefined;
  return {
    dsn: __SENTRY_DSN__,
    environment: import.meta.env.PROD ? "production" : "development",
    release: `tabaaq-desktop@${__APP_VERSION__}`,
    tracePropagationTargets: [],
    beforeSend: scrubEvent,
    beforeBreadcrumb: dropConsoleBreadcrumb,
  };
};
