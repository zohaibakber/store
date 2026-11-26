import type { Component, View } from "@effect/ui";
import { Fieldset as KitFieldset, type FieldsetProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

type KitFieldsetParts = Component.Headless.Parts<typeof KitFieldset>;

const styled = <M>(h: Html.H<M>, fieldset: KitFieldsetParts) => ({
  disabled: fieldset.disabled,
  legend: slot(fieldset.legend(h.div), "fieldset-legend", "font-medium text-foreground"),
});

export type FieldsetParts<M> = ReturnType<typeof styled<M>>;

export interface FieldsetOptions<M, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props?: FieldsetProps | undefined;
  readonly view: (fieldset: FieldsetParts<M>) => C;
}

export const Fieldset = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: FieldsetOptions<M, C>,
) =>
  KitFieldset(h, {
    key: options.key,
    props: options.props,
    view: (fieldset) =>
      slot(fieldset.root(h.fieldset), "fieldset").children(options.view(styled(h, fieldset))),
  });
