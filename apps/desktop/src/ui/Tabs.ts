import type { Component, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Tabs as KitTabs, type TabsEvents, type TabsProps } from "effect/ui/kit";

import { slot } from "@/ui/Slot";

type KitTabsParts = Component.Headless.Parts<typeof KitTabs>;

const styled = <M>(h: Html.H<M>, tabs: KitTabsParts) => {
  const indicator = tabs.indicator(
    slot(
      h.span,
      "tab-indicator",
      "absolute bottom-0 left-0 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) -translate-y-(--active-tab-bottom) transition-[width,translate] duration-200 ease-in-out",
      "-z-1 rounded-sm bg-background dark:bg-accent",
    ),
  );
  return {
    list: slot(
      tabs.list(h.div),
      "tabs-list",
      "relative z-0 flex h-8 w-fit items-center rounded-md bg-muted p-0.5 text-muted-foreground",
    ).forward((list) => list.children(indicator)),
    tab: (value: string) =>
      slot(
        tabs.tab({ element: h.button, value }),
        "tabs-tab",
        "focus-ring relative flex h-7 shrink-0 grow cursor-pointer items-center justify-center gap-2 rounded-sm px-2 text-sm font-medium whitespace-nowrap transition-colors hover:text-foreground data-active:text-foreground data-disabled:pointer-events-none data-disabled:opacity-64",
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
  readonly element?: Html.Element<M, R, Html.EventsOf<"div">, HTMLDivElement, "div"> | undefined;
  readonly view: (tabs: TabsParts<M>) => C;
}

export const Tabs = <M, R = never, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: TabsOptions<M, R, C>,
) => {
  const { element, view, ...child } = options;
  return KitTabs(h, {
    ...child,
    view: (tabs) =>
      slot(tabs.root(element ?? h.div), "tabs", "flex flex-col gap-2").children(
        view(styled(h, tabs)),
      ),
  });
};
