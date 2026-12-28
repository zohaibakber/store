import { Add01Icon } from "@hugeicons/core-free-icons";
import type { Html } from "effect/ui/html";

import { Icon } from "@/components/Icon";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";

export const NewSaleLink = <M>(h: Html.H<M>) =>
  Button(h, {
    element: h.a.attr("href", AppRoute.print(AppRoute.NewInvoice())),
  }).children(Icon(h, Add01Icon), "New sale");

export const BackToInvoicesLink = <M>(h: Html.H<M>) =>
  Button(h, {
    element: h.a.attr("href", AppRoute.print(AppRoute.Invoices())),
    variant: "outline",
  }).children("Back to invoices");
