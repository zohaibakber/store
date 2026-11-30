import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import type { ProductId } from "@store/contracts";

import { Icon, type IconData } from "@/components/Icon";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/ui/Empty";

export const EmptyState = <M>(
  h: Html.H<M>,
  options: { readonly icon: IconData; readonly title: string; readonly description: string },
) =>
  Empty(h).children(
    EmptyHeader(h).children(
      EmptyMedia(h, { variant: "icon" }).children(
        Icon(h, options.icon).attr("aria-hidden", "true"),
      ),
      EmptyTitle(h).children(options.title),
      EmptyDescription(h).children(options.description),
    ),
  );

export const ViewAll = <M>(
  h: Html.H<M>,
  options: { readonly href: string; readonly label: string },
) =>
  Button(h, { element: h.a.attr("href", options.href), size: "xs", variant: "ghost" }).children(
    options.label,
    Icon(h, ArrowRight01Icon).attr("aria-hidden", "true"),
  );

export const End = <M, const C extends View.Children<M, never>>(h: Html.H<M>, children: C) =>
  h.div.class("text-right tabular-nums").children(children);

export const Muted = <M>(h: Html.H<M>, text: string) =>
  h.span.class("text-muted-foreground").children(text);

export const productHref = (productId: ProductId) =>
  AppRoute.print(AppRoute.Product({ params: { productId }, search: {} }));

export const ProductLink = <M>(
  h: Html.H<M>,
  options: { readonly productId: ProductId; readonly name: string },
) =>
  h.a
    .attrs({ href: productHref(options.productId), title: options.name })
    .class(
      "min-w-0 truncate leading-tight font-medium outline-none before:absolute before:inset-0 focus-visible:underline",
    )
    .children(options.name);
