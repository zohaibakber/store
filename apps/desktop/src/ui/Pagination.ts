import type { Html } from "@effect/ui/html";
import { ArrowLeft01Icon, ArrowRight01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { Button, buttonVariants } from "@/ui/Button";
import { slot } from "@/ui/Slot";

type ButtonSize = NonNullable<Parameters<typeof buttonVariants>[0]>["size"];

export const Pagination = <M>(h: Html.H<M>) =>
  slot(h.nav.attr("aria-label", "pagination"), "pagination", "mx-auto flex w-full justify-center");

export const PaginationContent = <M>(h: Html.H<M>) =>
  slot(h.ul, "pagination-content", "flex flex-row items-center gap-1");

export const PaginationItem = <M>(h: Html.H<M>) => slot(h.li, "pagination-item");

export interface PaginationLinkOptions {
  readonly isActive?: boolean | undefined;
  readonly size?: ButtonSize;
}

const linkOf = <M, R, E, N, Tag extends string>(
  link: Html.Element<M, R, E, N, Tag>,
  isActive: boolean,
) =>
  slot(
    link.attrs({
      "aria-current": isActive ? "page" : undefined,
      "data-active": isActive ? "" : undefined,
    }),
    "pagination-link",
  );

export function PaginationLink<M>(
  h: Html.H<M>,
  options?: PaginationLinkOptions,
): Html.Element<M, never, Html.EventsOf<"a">, HTMLAnchorElement, "a">;
export function PaginationLink<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: PaginationLinkOptions & { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function PaginationLink<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: PaginationLinkOptions & {
    readonly element?: Html.Element<M, R, E, N, Tag> | undefined;
  } = {},
) {
  const { element, isActive = false, size = "icon" } = options;
  const variant = isActive ? "outline" : "ghost";
  return element === undefined
    ? linkOf(Button(h, { element: h.a, size, variant }), isActive)
    : linkOf(Button(h, { element, size, variant }), isActive);
}

const previousOf = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  link: Html.Element<M, R, E, N, Tag>,
) =>
  slot(
    link.attr("aria-label", "Go to previous page"),
    "pagination-link",
    "max-sm:aspect-square max-sm:p-0",
  ).children(
    Icon(h, ArrowLeft01Icon, { class: "sm:-ms-1" }).attr("aria-hidden", "true"),
    h.span.class("max-sm:hidden").children("Previous"),
  );

const nextOf = <M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  link: Html.Element<M, R, E, N, Tag>,
) =>
  slot(
    link.attr("aria-label", "Go to next page"),
    "pagination-link",
    "max-sm:aspect-square max-sm:p-0",
  ).children(
    h.span.class("max-sm:hidden").children("Next"),
    Icon(h, ArrowRight01Icon, { class: "sm:-me-1" }).attr("aria-hidden", "true"),
  );

export function PaginationPrevious<M>(
  h: Html.H<M>,
  options?: undefined,
): Html.Element<M, never, Html.EventsOf<"a">, HTMLAnchorElement, "a">;
export function PaginationPrevious<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function PaginationPrevious<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element?: Html.Element<M, R, E, N, Tag> | undefined } = {},
) {
  const { element } = options;
  return element === undefined
    ? previousOf(h, PaginationLink(h, { size: "default" }))
    : previousOf(h, PaginationLink(h, { element, size: "default" }));
}

export function PaginationNext<M>(
  h: Html.H<M>,
  options?: undefined,
): Html.Element<M, never, Html.EventsOf<"a">, HTMLAnchorElement, "a">;
export function PaginationNext<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element: Html.Element<M, R, E, N, Tag> },
): Html.Element<M, R, E, N, Tag>;
export function PaginationNext<M, R, E, N, Tag extends string>(
  h: Html.H<M>,
  options: { readonly element?: Html.Element<M, R, E, N, Tag> | undefined } = {},
) {
  const { element } = options;
  return element === undefined
    ? nextOf(h, PaginationLink(h, { size: "default" }))
    : nextOf(h, PaginationLink(h, { element, size: "default" }));
}

export const PaginationEllipsis = <M>(h: Html.H<M>) =>
  slot(
    h.span.attr("aria-hidden", "true"),
    "pagination-ellipsis",
    "flex min-w-7 justify-center",
  ).children(
    Icon(h, MoreHorizontalIcon, { class: "size-5 sm:size-4" }),
    h.span.class("sr-only").children("More pages"),
  );
