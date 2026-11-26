import type { Component, View } from "@effect/ui";
import { Tabs as KitTabs, type TabsEvents, type TabsProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export type TabsVariant = "default" | "underline";

type KitTabsParts = Component.Headless.Parts<typeof KitTabs>;

const styled = <M>(h: Html.H<M>, tabs: KitTabsParts, variant: TabsVariant) => {
  const indicator = tabs.indicator(
    slot(
      h.span,
      "tab-indicator",
      "absolute bottom-0 left-0 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) -translate-y-(--active-tab-bottom) transition-[width,translate] duration-200 ease-in-out",
      variant === "underline"
        ? "z-10 bg-primary data-[orientation=horizontal]:h-0.5 data-[orientation=horizontal]:translate-y-px data-[orientation=vertical]:w-0.5 data-[orientation=vertical]:-translate-x-px"
        : "-z-1 rounded-md bg-background shadow-sm/5 dark:bg-input",
    ),
  );
  return {
    list: slot(
      tabs.list(h.div),
      "tabs-list",
      "relative z-0 flex w-fit items-center justify-center gap-x-0.5 text-muted-foreground",
      "data-[orientation=vertical]:flex-col",
      variant === "default"
        ? "rounded-lg bg-muted p-0.5 text-muted-foreground/72"
        : "data-[orientation=horizontal]:py-1 data-[orientation=vertical]:px-1 *:data-[slot=tabs-tab]:hover:bg-accent",
    ).forward((list) => list.children(indicator)),
    tab: (value: string) =>
      slot(
        tabs.tab({ element: h.button, value }),
        "tabs-tab",
        "relative flex h-9 shrink-0 grow cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-[calc(--spacing(2.5)-1px)] text-base font-medium whitespace-nowrap transition-[color,background-color,box-shadow] outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring data-[orientation=vertical]:w-full data-[orientation=vertical]:justify-start sm:h-8 sm:text-sm data-disabled:pointer-events-none data-disabled:opacity-64 data-active:text-foreground [&_svg]:pointer-events-none [&_svg]:-mx-0.5 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
      ),
    panel: (value: string) => {
      const panel = tabs.panel({ element: h.div, value });
      return panel === undefined ? undefined : slot(panel, "tabs-content", "flex-1 outline-none");
    },
  };
};

export type TabsParts<M> = ReturnType<typeof styled<M>>;

export interface TabsOptions<M, R, C extends View.Children<M>> extends View.Child.Options<
  TabsProps,
  TabsEvents,
  M
> {
  readonly variant?: TabsVariant | undefined;
  readonly element?: Html.Element<M, R, Html.EventsOf<"div">, HTMLDivElement, "div"> | undefined;
  readonly view: (tabs: TabsParts<M>) => C;
}

export const Tabs = <M, R = never, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: TabsOptions<M, R, C>,
) => {
  const { element, variant = "default", view, ...child } = options;
  return KitTabs(h, {
    ...child,
    view: (tabs) =>
      slot(
        tabs.root(element ?? h.div),
        "tabs",
        "flex flex-col gap-2 data-[orientation=vertical]:flex-row",
      ).children(view(styled(h, tabs, variant))),
  });
};
