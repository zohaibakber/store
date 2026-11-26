import type { Component, View } from "@effect/ui";
import { Field as KitField, type FieldProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

type KitFieldParts = Component.Headless.Parts<typeof KitField>;

const styled = <M>(h: Html.H<M>, field: KitFieldParts) => ({
  ...field,
  label: slot(
    field.label(h.label),
    "field-label",
    "inline-flex items-center gap-2 text-base/4.5 font-medium text-foreground sm:text-sm/4 data-disabled:opacity-64",
  ),
  item: slot(h.div, "field-item", "flex"),
  get description() {
    return slot(field.description(h.p), "field-description", "text-xs text-muted-foreground");
  },
  error: (() => {
    const error = field.error(h.div);
    return error === undefined
      ? undefined
      : slot(error, "field-error", "text-xs text-destructive-foreground");
  })(),
});

export type FieldParts<M> = ReturnType<typeof styled<M>>;

export interface FieldOptions<M, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props?: FieldProps | undefined;
  readonly element?:
    | Html.Element<M, never, Html.EventsOf<"div">, HTMLDivElement, "div">
    | undefined;
  readonly view: (field: FieldParts<M>) => C;
}

export const Field = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: FieldOptions<M, C>,
) =>
  KitField(h, {
    key: options.key,
    props: options.props,
    view: (field) =>
      slot(
        field.root(options.element ?? h.div),
        "field",
        "flex flex-col items-start gap-2",
      ).children(options.view(styled(h, field))),
  });
