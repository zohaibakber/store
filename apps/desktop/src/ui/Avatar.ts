import type { View } from "@effect/ui";
import { Avatar as KitAvatar, type AvatarProps } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import type { ClassValue } from "clsx";

import { slot } from "@/ui/Slot";

export interface AvatarOptions<M, C extends View.Children<M>> {
  readonly key?: string | undefined;
  readonly props: AvatarProps;
  readonly alt?: string | undefined;
  readonly class?: ClassValue | undefined;
  readonly fallback?: C | undefined;
}

export const Avatar = <M, const C extends View.Children<M> = never>(
  h: Html.H<M>,
  options: AvatarOptions<M, C>,
) =>
  KitAvatar(h, {
    key: options.key,
    props: options.props,
    view: (avatar) =>
      slot(
        avatar.root(h.span),
        "avatar",
        "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-background align-middle text-xs font-medium select-none",
        options.class,
      ).children(
        avatar.image(
          slot(h.img.attr("alt", options.alt ?? ""), "avatar-image", "size-full object-cover"),
        ),
        avatar
          .fallback(
            slot(
              h.span,
              "avatar-fallback",
              "flex size-full items-center justify-center rounded-full bg-muted",
            ),
          )
          ?.children(options.fallback),
      ),
  });
