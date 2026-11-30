import type { Html } from "@effect/ui/html";
import { Add01Icon } from "@hugeicons/core-free-icons";

import { Icon } from "@/components/Icon";
import { AppRoute } from "@/routes";
import { Button } from "@/ui/Button";

export const NewSaleLink = <M>(h: Html.H<M>) =>
  Button(h, {
    element: h.a.attr("href", AppRoute.print(AppRoute.NewInvoice())),
    size: "sm",
  }).children(Icon(h, Add01Icon).attr("aria-hidden", "true"), "New sale");

export const BackToInvoicesLink = <M>(h: Html.H<M>) =>
  Button(h, {
    element: h.a.attr("href", AppRoute.print(AppRoute.Invoices())),
    size: "sm",
    variant: "outline",
  }).children("Back to invoices");
