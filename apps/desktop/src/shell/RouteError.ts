import type { Html } from "@effect/ui/html";
import { Alert02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/ui/Alert";
import { Button } from "@/ui/Button";

const hasMessage = Schema.is(Schema.Struct({ message: Schema.NonEmptyString }));

export const RouteError = <M>(
  h: Html.H<M>,
  options: { readonly error: unknown; readonly onRetry: M },
) =>
  h.div
    .class("mx-auto w-full max-w-5xl p-4")
    .children(
      Alert(h, { variant: "error" }).children(
        Icon(h, Alert02Icon).attr("aria-hidden", "true"),
        AlertTitle(h).children("This page could not load"),
        AlertDescription(h).children(
          hasMessage(options.error) ? options.error.message : "Something went wrong.",
        ),
        AlertAction(h).children(
          Button(h, { size: "sm", variant: "outline" })
            .on("click", options.onRetry)
            .children(Icon(h, RefreshIcon).attr("aria-hidden", "true"), "Try again"),
        ),
      ),
    );
