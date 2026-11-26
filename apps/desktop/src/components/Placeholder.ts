import type { Html } from "@effect/ui/html";

import { AppRoute } from "@/routes";

export const Placeholder = <M>(h: Html.H<M>, route: AppRoute) =>
  h.main.children(h.h1(route._tag), h.p(AppRoute.print(route)));
