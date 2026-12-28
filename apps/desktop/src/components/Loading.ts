import type { Html } from "effect/ui/html";

import { WindowDragArea } from "@/shell/WindowDragArea";
import { Spinner } from "@/ui/Spinner";

export const Brand = <M>(h: Html.H<M>, className: string) =>
  import.meta.env.DEV
    ? h.img.attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-dev.svg` }).class(className)
    : [
        h.img
          .attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-light.svg` })
          .class(className, "dark:hidden"),
        h.img
          .attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-dark.svg` })
          .class(className, "hidden dark:block"),
      ];

export const Loading = <M>(h: Html.H<M>, label = "Loading") =>
  h.main
    .class("relative flex min-h-svh items-center justify-center bg-background")
    .children(
      WindowDragArea(h),
      h.div
        .attr("aria-label", label)
        .class("flex size-24 items-center justify-center")
        .children(Brand(h, "size-16 rounded-lg object-contain")),
    );

export const PageLoading = <M>(h: Html.H<M>) =>
  h.div
    .attr("aria-busy", "true")
    .class("flex h-full min-h-64 w-full items-center justify-center p-4 text-muted-foreground")
    .children(Spinner(h).attr("aria-label", "Loading").attr("class", "size-5"));
