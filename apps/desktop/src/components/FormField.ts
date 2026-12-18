import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Field, type FieldParts } from "@/ui/Field";

/**
 * What a form field hands its control. A control the view draws itself goes
 * through `control`, which gives it the field's id, `aria-invalid` and an
 * `aria-describedby` naming the description and the shown error. A control
 * drawn inside another component, which can't take that builder, gets the
 * same ids as `describedBy` and writes them on its own element.
 */
export interface FormFieldControl<M> {
  readonly control: FieldParts<M>["control"];
  readonly describedBy: string | undefined;
}

export const FormField = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly id: string;
    readonly label: string;
    readonly control: (field: FormFieldControl<M>) => C;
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
    view: (field) => {
      const description =
        options.description === undefined
          ? undefined
          : field.description.children(options.description);
      const error = options.error === undefined ? undefined : field.error?.children(options.error);
      const describedBy = [description, error]
        .flatMap((part) => (part === undefined ? [] : [part.elementAttrs.id]))
        .join(" ");
      return [
        field.label.children(options.label),
        ...options.control({
          control: field.control,
          describedBy: describedBy === "" ? undefined : describedBy,
        }),
        description,
        error,
      ];
    },
  });
