import * as Predicate from "effect/Predicate";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { InputGroup, InputGroupAddon, InputGroupText } from "@/ui/InputGroup";
import { NumberField, type NumberFieldOptions } from "@/ui/NumberField";

export const NumberControl = <M, const A extends View.Children<M, never>>(
  h: Html.H<M>,
  options: Omit<NumberFieldOptions<M, never>, "view"> & { readonly addon: A | string },
) => {
  const { addon, ...field } = options;
  return InputGroup(h).children(
    NumberField(h, { ...field, view: (parts) => [parts.input] }),
    InputGroupAddon(h, { align: "inline-end" }).children(
      Predicate.isString(addon) ? InputGroupText(h).children(addon) : addon,
    ),
  );
};
