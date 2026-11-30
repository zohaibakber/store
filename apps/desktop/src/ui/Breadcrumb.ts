import type { Html } from "@effect/ui/html";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { slot } from "@/ui/Slot";

export const Breadcrumb = <M>(h: Html.H<M>) =>
  slot(h.nav.attr("aria-label", "Breadcrumb"), "breadcrumb");

export const BreadcrumbList = <M>(h: Html.H<M>) =>
  slot(
    h.ol,
    "breadcrumb-list",
    "flex flex-wrap items-center gap-1.5 text-sm wrap-break-word text-muted-foreground",
  );

export const BreadcrumbItem = <M>(h: Html.H<M>) =>
  slot(h.li, "breadcrumb-item", "inline-flex items-center gap-1.5");

export function BreadcrumbLink<M>(
  h: Html.H<M>,
  options?: undefined,
): Html.Element<M, never, Html.EventsOf<"a">, HTMLAnchorElement, "a">;
export function BreadcrumbLink<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function BreadcrumbLink<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element?: Html.Element<M, R, E, N, Tag> | undefined } = {},
) {
  const base = "transition-colors hover:text-foreground";
  return options.element === undefined
    ? slot(h.a, "breadcrumb-link", base)
    : slot(options.element, "breadcrumb-link", base);
}

export const BreadcrumbPage = <M>(h: Html.H<M>) =>
  slot(h.span.attr("aria-current", "page"), "breadcrumb-page", "font-normal text-foreground");

export const BreadcrumbSeparator = <M>(h: Html.H<M>) =>
  slot(
    h.li.attrs({ "aria-hidden": "true", role: "presentation" }),
    "breadcrumb-separator",
    "opacity-80",
  ).children("/");

export const BreadcrumbEllipsis = <M>(h: Html.H<M>) =>
  slot(
    h.span.attrs({ "aria-hidden": "true", role: "presentation" }),
    "breadcrumb-ellipsis",
  ).children(
    Icon(h, MoreHorizontalIcon, { class: "size-4" }),
    h.span.class("sr-only").children("More"),
  );
