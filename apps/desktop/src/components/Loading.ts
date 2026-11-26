import type { Html } from "@effect/ui/html";

import { WindowDragStrip } from "@/shell/WindowControls";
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
      WindowDragStrip(h),
      h.div
        .attr("aria-label", label)
        .class("flex size-24 items-center justify-center")
        .children(Brand(h, "size-16 rounded-xl object-contain")),
    );

export const LoadingSpinner = <M>(
  h: Html.H<M>,
  options: { readonly class?: string; readonly label?: string } = {},
) =>
  h.div
    .attr("aria-busy", "true")
    .class("flex w-full items-center justify-center text-muted-foreground", options.class)
    .children(
      Spinner(h)
        .attr("aria-label", options.label ?? "Loading")
        .attr("class", "size-5"),
    );

export const PageLoading = <M>(h: Html.H<M>) => LoadingSpinner(h, { class: "h-full min-h-64 p-4" });
