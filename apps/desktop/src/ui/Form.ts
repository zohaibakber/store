import type { View } from "@effect/ui";
import { Form as KitForm, type FormEvents } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export interface FormOptions<M, C extends View.Children<M>> extends View.Child.Options<
  Record<never, never>,
  FormEvents,
  M
> {
  readonly children: C;
}

export const Form = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  options: FormOptions<M, C>,
) => {
  const { children, ...child } = options;
  return KitForm(h, {
    ...child,
    view: (form) => slot(form.root(h.form), "form").children(children),
  });
};
