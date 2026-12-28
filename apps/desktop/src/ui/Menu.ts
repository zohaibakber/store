import type { View } from "effect/ui";
import type * as Component from "effect/ui/Component";
import type { Html } from "effect/ui/html";
import { Menu as KitMenu } from "effect/ui/kit";

import { Icon } from "@/components/Icon";
import {
  checkIcon,
  listGroupLabel,
  listItem,
  listSeparator,
  popupList,
  popupReset,
  popupSurface,
} from "@/ui/OverlayStyle";
import { slot } from "@/ui/Slot";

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

const itemBase = `flex ${listItem} gap-2 data-popup-open:bg-accent data-[variant=destructive]:text-destructive-foreground`;

const markedItemBase = `grid ${listItem} gap-2`;

type ItemVariant = "default" | "destructive";

const menuPositionerClass = `z-50 ${popupReset}`;
const checkboxDefaultClass = `${markedItemBase} grid-cols-[1rem_1fr]`;

export const MenuPopup = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  menu: MenuParts,
  options: { readonly children: C },
) =>
  menu
    .positioner(slot(h.div, "menu-positioner", menuPositionerClass))
    .children(
      menu
        .popup(slot(h.div, "menu-popup", `${popupSurface} min-w-40`))
        .children(h.div.class(`w-full ${popupList}`).children(options.children)),
    );

export const MenuItem = <M>(
  h: Html.H<M>,
  menu: MenuParts,
  options: {
    readonly value: string;
    readonly variant?: ItemVariant;
  },
) =>
  menu.item({
    element: slot(h.div, "menu-item", itemBase).attrs({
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
    readonly variant?: ItemVariant;
  },
) =>
  menu.linkItem({
    closeOnClick: true,
    element: slot(h.a, "menu-link-item", itemBase).attrs({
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
  },
) => {
  const { children, value } = options;
  const item = menu.checkboxItem({
    element: slot(h.div, "menu-checkbox-item", checkboxDefaultClass),
    value,
  });
  return item.children(
    menu
      .checkboxItemIndicator({ element: h.span.class("col-start-1"), value })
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
        .radioItemIndicator({ element: h.span.class("col-start-1"), value: options.value })
        ?.children(Icon(h, checkIcon)),
      h.span.class("col-start-2").children(options.children),
    );

export const MenuGroup = <M>(h: Html.H<M>, menu: MenuParts, options: { readonly group: string }) =>
  menu.group({ element: slot(h.div, "menu-group"), group: options.group });

export const MenuGroupLabel = <M>(
  h: Html.H<M>,
  menu: MenuParts,
  options: { readonly group: string },
) =>
  menu.groupLabel({
    element: slot(h.div, "menu-label", listGroupLabel),
    group: options.group,
  });

export const MenuSeparator = <M>(h: Html.H<M>, menu: MenuParts) =>
  menu.separator(slot(h.div, "menu-separator", listSeparator));

export const MenuShortcut = <M>(h: Html.H<M>) =>
  slot(h.kbd, "menu-shortcut", "ms-auto font-sans text-xs font-medium text-muted-foreground");
