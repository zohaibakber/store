import type { Html } from "@effect/ui/html";

export const Loading = <M>(h: Html.H<M>, label = "Loading") =>
  h.main.class("relative flex min-h-svh items-center justify-center bg-background").children(
    h.div.class("absolute inset-x-0 top-0 z-0 h-10 [-webkit-app-region:drag]"),
    h.div
      .attr("aria-label", label)
      .class("flex size-24 items-center justify-center")
      .children(
        import.meta.env.DEV
          ? h.img
              .attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-dev.svg` })
              .class("size-16 rounded-xl object-contain")
          : [
              h.img
                .attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-light.svg` })
                .class("size-16 rounded-xl object-contain dark:hidden"),
              h.img
                .attrs({ alt: "", src: `${import.meta.env.BASE_URL}logo-dark.svg` })
                .class("hidden size-16 rounded-xl object-contain dark:block"),
            ],
      ),
  );
