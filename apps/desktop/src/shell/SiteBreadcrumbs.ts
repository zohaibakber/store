import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { formatInvoiceNumber } from "@store/contracts";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { breadcrumbsOf } from "@/domain/RouteMeta";
import { InvoiceDetail } from "@/queries/InvoiceDetail";
import { ProductDetail } from "@/queries/ProductDetail";
import { AppRoute } from "@/routes";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/ui/Breadcrumb";

const leafOf = (route: AppRoute) =>
  route._tag === "Invoice"
    ? { invoice: route.params.invoiceId }
    : route._tag === "Product"
      ? { product: route.params.productId }
      : {};

export const SiteBreadcrumbsNoDeps = Html.component({
  name: "SiteBreadcrumbs",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    product: {
      query: ProductDetail,
      args: ({ props }) => {
        const { product } = leafOf(props.route);
        return product === undefined ? undefined : { id: product };
      },
    },
    invoice: {
      query: InvoiceDetail,
      args: ({ props }) => {
        const { invoice } = leafOf(props.route);
        return invoice === undefined ? undefined : { id: invoice };
      },
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const product = Option.flatMap(AsyncResult.value(h.queries.product), Option.fromNullishOr);
    const invoice = Option.flatMap(AsyncResult.value(h.queries.invoice), Option.fromNullishOr);
    const leaf = Option.match(product, {
      onNone: () =>
        Option.match(invoice, {
          onNone: () => undefined,
          onSome: (found) => `#${formatInvoiceNumber(found.invoiceNumber)}`,
        }),
      onSome: (found) => found.name,
    });
    return Crumbs(h, route, leaf);
  },
});

export const SiteBreadcrumbs = SiteBreadcrumbsNoDeps.pipe(
  Component.provide([ProductDetail.layer, InvoiceDetail.layer]),
);

const Crumbs = <M>(h: Html.H<M>, route: AppRoute, leaf: string | undefined) => {
  const crumbs = breadcrumbsOf(route).map((crumb, index, all) =>
    index === all.length - 1 && leaf !== undefined ? { ...crumb, label: leaf } : crumb,
  );
  const last = crumbs.length - 1;
  return Breadcrumb(h)
    .class("min-w-0 overflow-hidden")
    .children(
      BreadcrumbList(h)
        .class("flex-nowrap")
        .children(
          crumbs.flatMap((crumb, index) => {
            const isCurrent = index === last;
            const isDistant = index < crumbs.length - 2;
            return [
              index > 0 &&
                BreadcrumbSeparator(h)
                  .key(`${crumb.label}-separator`)
                  .class("shrink-0", index < last && "max-lg:hidden"),
              BreadcrumbItem(h)
                .key(crumb.label)
                .class(
                  "min-w-0",
                  isCurrent ? "shrink" : "max-w-40 shrink-[2]",
                  isDistant && "max-lg:hidden",
                )
                .children(
                  isCurrent
                    ? BreadcrumbPage(h).class("min-w-0 truncate").children(crumb.label)
                    : BreadcrumbLink(h)
                        .attr("href", AppRoute.print(crumb.route))
                        .class("min-w-0 truncate")
                        .children(crumb.label),
                ),
            ];
          }),
        ),
    );
};
