import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { PageContent, PageLayout } from "@/components/PageLayout";
import { Alert, AlertDescription, AlertTitle } from "@/ui/Alert";

const hasMessage = Schema.is(Schema.Struct({ message: Schema.NonEmptyString }));

export const DetailLoadError = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: { readonly error: unknown; readonly subject: string; readonly children?: C },
) => {
  const alert = Alert(h, { variant: "error" }).children(
    Icon(h, Alert02Icon).attr("aria-hidden", "true"),
    AlertTitle(h).children(`Could not load ${options.subject}`),
    AlertDescription(h).children(
      hasMessage(options.error)
        ? options.error.message
        : `The ${options.subject} could not be loaded.`,
    ),
  );
  return PageLayout(h, { width: "narrow" }).children(
    options.children === undefined
      ? alert
      : PageContent(h).children(alert, h.div.children(options.children)),
  );
};
