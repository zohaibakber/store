import { Head } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { PageLoading } from "@/components/Loading";
import { titleOf } from "@/domain/RouteMeta";
import { SaleScreen } from "@/invoices/SaleScreen";
import { saleProductIds } from "@/lib/sale-drafts";
import { AppRoute } from "@/routes";
import { RecentProductsProvider } from "@/workspace/RecentProductsProvider";
import { SaleDraftsProvider } from "@/workspace/SaleDraftsProvider";

export const NewInvoicePageNoDeps = Html.component({
  name: "NewInvoicePage",
  props: Schema.Struct({ route: AppRoute.subset(["NewInvoice"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { drafts: SaleDraftsProvider, recents: RecentProductsProvider },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(titleOf(props.route))],
  view: (h) => {
    const { drafts } = h.reads.drafts;
    if (drafts === null) return PageLoading(h);
    const active = drafts.drafts.find((open) => open.id === drafts.activeId);
    return SaleScreen(h, {
      key: "sale",
      props: {
        route: h.props.route,
        productIds: saleProductIds(drafts),
        draftIds: drafts.drafts.map((open) => open.id),
        recentIds: active?.lines.length === 0 ? h.reads.recents.map((recent) => recent.id) : [],
      },
    });
  },
});

export const NewInvoicePage = NewInvoicePageNoDeps;
