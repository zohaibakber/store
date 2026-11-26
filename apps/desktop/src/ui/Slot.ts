import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { cn } from "@/lib/utils";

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
  return element
    .attr("data-slot", name)
    .forward((node) => node.attr("class", cn(base, node.elementAttrs.class) || undefined));
}
