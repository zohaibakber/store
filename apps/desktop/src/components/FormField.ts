import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";

import { Field } from "@/ui/Field";

export const FormField = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly id: string;
    readonly label: string;
    readonly control: C;
    readonly description?: string | undefined;
    readonly error?: string | undefined;
    readonly invalid?: boolean;
  },
) =>
  Field(h, {
    key: options.id,
    props: {
      described: options.description !== undefined,
      id: options.id,
      invalid: options.invalid ?? options.error !== undefined,
    },
    view: (field) => [
      field.label.children(options.label),
      ...options.control,
      options.description !== undefined && field.description.children(options.description),
      options.error !== undefined && field.error?.children(options.error),
    ],
  });
