import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import type { View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import type { Html } from "effect/ui/html";
import { Menu as KitMenu } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import {
  checkIcon,
  listGroupLabel,
  listIcons,
  listItem,
  listSeparator,
  popupReset,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

export { MenuTrigger } from "effect/ui/kit";

export type MenuParts = Component.Headless.Parts<typeof KitMenu>;

type MenuOptions<Msg, RV, RF> = Parameters<typeof KitMenu<Msg, RV, RF>>[1];

export const Menu = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: MenuOptions<Msg, RV, RF>,
) =>
  KitMenu<Msg, RV, RF>(h, {
    ...options,
    props: { align: "center", sideOffset: 4, ...options.props },
  });

export const MenuSub = <Msg, RV = never, RF = never>(
  h: View.Helper<Msg, unknown>,
  options: MenuOptions<Msg, RV, RF>,
) =>
  KitMenu<Msg, RV, RF>(h, {
    ...options,
    props: { align: "start", alignOffset: -5, side: "inline-end", sideOffset: 0, ...options.props },
  });

const itemBase = `flex ${listItem} text-foreground select-none gap-2 data-inset:ps-8 data-[variant=destructive]:text-destructive-foreground [&>svg]:pointer-events-none [&>svg]:-mx-0.5 [&>svg]:shrink-0 [&>svg:not([class*='opacity-'])]:opacity-80 [&>svg:not([class*='size-'])]:size-4.5 sm:[&>svg:not([class*='size-'])]:size-4`;

const markedItemBase = `grid ${listItem} gap-2 py-1 ps-2 text-foreground in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] ${listIcons}`;

type ItemVariant = "default" | "destructive";

const menuPositionerClass = `z-50 ${popupReset}`;
const checkboxSwitchClass = `${markedItemBase} grid-cols-[1fr_auto] gap-4 pe-1.5`;
const checkboxDefaultClass = `${markedItemBase} grid-cols-[.75rem_1fr] pe-4`;
const menuGroupLabelClass = `${listGroupLabel} data-inset:ps-9 sm:data-inset:ps-8`;

export const MenuPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  menu: MenuParts,
  options: { readonly children: C },
) =>
  menu
    .positioner(slot(h.div, "menu-positioner", menuPositionerClass))
    .children(
      menu
        .popup(
          slot(
            h.div,
            "menu-popup",
            "relative flex origin-(--transform-origin) rounded-lg border bg-popover shadow-lg/5 outline-none not-dark:bg-clip-padding not-[class*='w-']:min-w-32 before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] focus:outline-none dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
          ),
        )
        .children(
          h.div
            .class("max-h-(--available-height) w-full overflow-y-auto p-1")
            .children(options.children),
        ),
    );

export const MenuItem = <M>(
  h: Html.H<M>,
  menu: MenuParts,
  options: {
    readonly value: string;
    readonly inset?: boolean;
    readonly variant?: ItemVariant;
  },
) =>
  menu.item({
    element: slot(h.div, "menu-item", itemBase).attrs({
      "data-inset": options.inset === true ? "" : undefined,
      "data-variant": options.variant ?? "default",
    }),
    value: options.value,
  });

export const MenuLinkItem = <M>(
  h: Html.H<M>,
  menu: MenuParts,
  options: {
    readonly value: string;
    readonly href: string;
    readonly inset?: boolean;
    readonly variant?: ItemVariant;
    readonly closeOnClick?: boolean;
  },
) =>
  menu.linkItem({
    closeOnClick: options.closeOnClick ?? true,
    element: slot(h.a, "menu-link-item", itemBase).attrs({
      "data-inset": options.inset === true ? "" : undefined,
      "data-variant": options.variant ?? "default",
      href: options.href,
    }),
    value: options.value,
  });

export const MenuCheckboxItem = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  menu: MenuParts,
  options: {
    readonly value: string;
    readonly children: C;
    readonly variant?: "default" | "switch";
  },
) => {
  const { children, value, variant = "default" } = options;
  const item = menu.checkboxItem({
    element: slot(
      h.div,
      "menu-checkbox-item",
      variant === "switch" ? checkboxSwitchClass : checkboxDefaultClass,
    ),
    value,
  });
  return variant === "switch"
    ? item.children(
        h.span.class("col-start-1").children(children),
        menu
          .checkboxItemIndicator({
            element: h.span.class(
              "inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px inset-shadow-[0_1px_--theme(--color-black/4%)] transition-[background-color,box-shadow] duration-200 outline-none [--thumb-size:--spacing(4)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background sm:[--thumb-size:--spacing(3)] data-checked:bg-primary data-unchecked:bg-input data-disabled:opacity-64",
            ),
            keepMounted: true,
            value,
          })
          ?.children(
            h.span.class(
              "pointer-events-none block aspect-square h-full origin-left rounded-(--thumb-size) bg-background shadow-sm/5 will-change-transform [transition:translate_.15s,border-radius_.15s,scale_.1s_.1s,transform-origin_.15s] in-[[data-slot=menu-checkbox-item]:active]:rounded-[var(--thumb-size)/calc(var(--thumb-size)*1.10)] in-[[data-slot=menu-checkbox-item]:active]:not-data-disabled:scale-x-110 in-[[data-slot=menu-checkbox-item][data-checked]]:origin-[var(--thumb-size)_50%] in-[[data-slot=menu-checkbox-item][data-checked]]:translate-x-[calc(var(--thumb-size)-4px)]",
            ),
          ),
      )
    : item.children(
        menu
          .checkboxItemIndicator({ element: h.span.class("col-start-1 -ms-0.5"), value })
          ?.children(Icon(h, checkIcon)),
        h.span.class("col-start-2").children(children),
      );
};

export const MenuRadioGroup = <M>(h: Html.H<M>, menu: MenuParts) =>
  menu.radioGroup(slot(h.div, "menu-radio-group"));

export const MenuRadioItem = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  menu: MenuParts,
  options: { readonly value: string; readonly children: C },
) =>
  menu
    .radioItem({
      element: slot(h.div, "menu-radio-item", checkboxDefaultClass),
      value: options.value,
    })
    .children(
      menu
        .radioItemIndicator({ element: h.span.class("col-start-1 -ms-0.5"), value: options.value })
        ?.children(Icon(h, checkIcon)),
      h.span.class("col-start-2").children(options.children),
    );

export const MenuGroup = <M>(h: Html.H<M>, menu: MenuParts, options: { readonly group: string }) =>
  menu.group({ element: slot(h.div, "menu-group"), group: options.group });

export const MenuGroupLabel = <M>(
  h: Html.H<M>,
  menu: MenuParts,
  options: { readonly group: string; readonly inset?: boolean },
) =>
  menu.groupLabel({
    element: slot(h.div, "menu-label", menuGroupLabelClass).attr(
      "data-inset",
      options.inset === true ? "" : undefined,
    ),
    group: options.group,
  });

export const MenuSeparator = <M>(h: Html.H<M>, menu: MenuParts) =>
  menu.separator(slot(h.div, "menu-separator", listSeparator));

export const MenuShortcut = <M>(h: Html.H<M>) =>
  slot(
    h.kbd,
    "menu-shortcut",
    "ms-auto font-sans text-xs font-medium tracking-widest text-muted-foreground/72",
  );

export const MenuSubTrigger = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  menu: MenuParts,
  submenu: MenuParts,
  options: { readonly value: string; readonly children: C; readonly inset?: boolean },
) =>
  menu
    .item({
      element: submenu
        .submenuTrigger(
          slot(
            h.div,
            "menu-sub-trigger",
            `flex min-h-8 items-center gap-2 rounded-sm px-2 py-1 text-base text-foreground outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-inset:ps-8 data-popup-open:bg-accent data-popup-open:text-accent-foreground sm:min-h-7 sm:text-sm data-disabled:pointer-events-none data-disabled:opacity-64 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&>svg:not(:last-child)]:-mx-0.5`,
          ),
        )
        .attr("data-inset", options.inset === true ? "" : undefined),
      value: options.value,
    })
    .children(
      options.children,
      Icon(h, ArrowRight01Icon).attr("class", "ms-auto -me-0.5 opacity-80"),
    );
