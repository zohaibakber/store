import type { ClassValue } from "clsx";
import * as Predicate from "effect/Predicate";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { cn } from "@/lib/utils";

const singleClassOf = (values: ReadonlyArray<ClassValue>): string | null | undefined => {
  let found: string | undefined;
  for (const value of values) {
    if (!value) continue;
    if (!Predicate.isString(value) || found !== undefined) return null;
    found = value;
  }
  return found;
};

export function slot<Msg, R, E, N, Tag extends string>(
  element: Html.Element<Msg, R, E, N, Tag>,
  name: string,
  ...base: ReadonlyArray<ClassValue>
): Html.Element<Msg, R, E, N, Tag>;
export function slot<Msg, R, E, N, Tag extends string>(
  element: Html.VoidElement<Msg, R, E, N, Tag>,
  name: string,
  ...base: ReadonlyArray<ClassValue>
): Html.VoidElement<Msg, R, E, N, Tag>;
export function slot<Msg, R, E, N, Tag extends string>(
  element: View.ContainerBuilder<Msg, R, E, N, Tag>,
  name: string,
  ...base: ReadonlyArray<ClassValue>
): View.ContainerBuilder<Msg, R, E, N, Tag>;
export function slot(
  element: View.ElementBuilder<unknown, unknown, unknown, unknown, string>,
  name: string,
  ...base: ReadonlyArray<ClassValue>
) {
  const singleBase = singleClassOf(base);
  return element.attr("data-slot", name).forward((node) => {
    const extra = node.elementAttrs.class;
    if (extra === undefined && singleBase !== null) {
      return node.attr("class", singleBase || undefined);
    }
    if (singleBase === undefined && Predicate.isString(extra)) {
      return node.attr("class", extra || undefined);
    }
    return node.attr("class", cn(base, extra) || undefined);
  });
}
