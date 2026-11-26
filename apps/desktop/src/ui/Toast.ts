import type { View } from "@effect/ui";
import { ToastProvider, type ToastData, type ToastItem } from "@effect/ui-kit";
import type { Html } from "@effect/ui/html";
import {
  Alert02Icon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons";

import { Icon, type IconData } from "@/components/Icon";
import { Button } from "@/ui/Button";
import { slot } from "@/ui/Slot";
import { Spinner } from "@/ui/Spinner";

export { ToastProvider } from "@effect/ui-kit";
export type { ToastData, ToastItem } from "@effect/ui-kit";

export type ToastPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

type ToastInput = Omit<ToastData, "type">;

const typed = (type: string) => (toast: ToastInput) =>
  ({ _tag: "RequestedAdd", toast: { ...toast, type } }) as const;

export const Toast = {
  success: typed("success"),
  error: typed("error"),
  info: typed("info"),
  warning: typed("warning"),
  loading: typed("loading"),
  update: (id: string, changes: Partial<ToastInput> & { readonly type?: string }) =>
    ({ _tag: "RequestedUpdate", id, ...changes }) as const,
  close: (id: string) => ({ _tag: "RequestedClose", id }) as const,
};

export interface ToastControls<Msg> {
  readonly action?: { readonly label: string; readonly onClick: Msg } | undefined;
  readonly dismissLabel?: string | undefined;
}

const iconOf = (type: string | undefined): IconData | undefined => {
  switch (type) {
    case "error":
      return AlertCircleIcon;
    case "info":
      return InformationCircleIcon;
    case "success":
      return CheckmarkCircle02Icon;
    case "warning":
      return Alert02Icon;
    default:
      return undefined;
  }
};

const viewport =
  "fixed z-60 mx-auto flex w-[calc(100%-var(--toast-inset)*2)] max-w-90 [--toast-inset:--spacing(4)] sm:[--toast-inset:--spacing(8)] m-0 overflow-visible border-0 bg-transparent p-0 data-[position*=top]:top-(--toast-inset) data-[position*=top]:bottom-auto data-[position*=bottom]:bottom-(--toast-inset) data-[position*=bottom]:top-auto data-[position*=left]:left-(--toast-inset) data-[position*=left]:right-auto data-[position*=right]:right-(--toast-inset) data-[position*=right]:left-auto data-[position*=center]:left-1/2 data-[position*=center]:-translate-x-1/2 [-webkit-app-region:no-drag]";

const root = [
  "absolute z-[calc(9999-var(--toast-index))] h-(--toast-calc-height) w-full rounded-lg border bg-[color-mix(in_srgb,var(--popover),var(--color-black)_calc(1%*max(0,var(--toast-index,0))))] text-popover-foreground shadow-lg/5 select-none [-webkit-app-region:no-drag] [transition:transform_.5s_cubic-bezier(.22,1,.36,1),opacity_.5s,height_.15s,background-color_.5s] not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] data-expanded:bg-popover dark:bg-[color-mix(in_srgb,var(--popover),var(--color-black)_calc(6%*max(0,var(--toast-index,0))))] dark:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:data-expanded:bg-popover",
  "[--toast-swipe-movement-x:0px] [--toast-swipe-movement-y:0px]",
  "data-[position*=right]:right-0 data-[position*=right]:left-auto",
  "data-[position*=left]:right-auto data-[position*=left]:left-0",
  "data-[position*=center]:right-0 data-[position*=center]:left-0",
  "data-[position*=top]:top-0 data-[position*=top]:bottom-auto data-[position*=top]:origin-[50%_calc(50%-50%*min(var(--toast-index,0),1))]",
  "data-[position*=bottom]:top-auto data-[position*=bottom]:bottom-0 data-[position*=bottom]:origin-[50%_calc(50%+50%*min(var(--toast-index,0),1))]",
  "after:absolute after:left-0 after:h-[calc(var(--toast-gap)+1px)] after:w-full",
  "data-[position*=top]:after:top-full",
  "data-[position*=bottom]:after:bottom-full",
  "[--toast-calc-height:var(--toast-frontmost-height,var(--toast-height))] [--toast-gap:--spacing(3)] [--toast-peek:--spacing(3)] [--toast-scale:calc(max(0,1-(var(--toast-index)*.1)))] [--toast-shrink:calc(1-var(--toast-scale))]",
  "data-[position*=top]:[--toast-calc-offset-y:calc(var(--toast-offset-y)+var(--toast-index)*var(--toast-gap)+var(--toast-swipe-movement-y))]",
  "data-[position*=bottom]:[--toast-calc-offset-y:calc(var(--toast-offset-y)*-1+var(--toast-index)*var(--toast-gap)*-1+var(--toast-swipe-movement-y))]",
  "data-[position*=top]:transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*var(--toast-peek))+(var(--toast-shrink)*var(--toast-calc-height))))_scale(var(--toast-scale))]",
  "data-[position*=bottom]:transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--toast-peek))-(var(--toast-shrink)*var(--toast-calc-height))))_scale(var(--toast-scale))]",
  "data-limited:opacity-0",
  "data-expanded:h-(--toast-height)",
  "data-position:data-expanded:transform-[translateX(var(--toast-swipe-movement-x))_translateY(var(--toast-calc-offset-y))]",
  "data-[position*=top]:data-starting-style:transform-[translateY(calc(-100%-var(--toast-inset)))]",
  "data-[position*=bottom]:data-starting-style:transform-[translateY(calc(100%+var(--toast-inset)))]",
  "data-ending-style:opacity-0",
  "data-ending-style:not-data-limited:transform-[translateY(calc(100%+var(--toast-inset)))]",
];

export const Toasts = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly children: C;
    readonly position?: ToastPosition;
    readonly controls?: (toast: ToastItem) => ToastControls<NoInfer<M>> | undefined;
  },
) => {
  const { children, controls, position = "bottom-right" } = options;
  return ToastProvider(h, {
    view: (toastProvider) =>
      h.div.class("contents").children(
        children,
        toastProvider
          .viewport(slot(h.div, "toast-viewport", viewport).attr("data-position", position))
          .children(
            toastProvider.toasts.map((toast) => {
              const icon = iconOf(toast.type);
              const extra = controls?.(toast);
              return toastProvider
                .root({
                  element: slot(h.div, "toast-root", root).attr("data-position", position),
                  toast,
                })
                .children(
                  toastProvider
                    .content({
                      element: h.div.class(
                        "pointer-events-auto flex items-center justify-between gap-1.5 overflow-hidden px-3.5 py-3 text-sm transition-opacity duration-250 [-webkit-app-region:no-drag] data-behind:opacity-0 data-behind:not-data-expanded:pointer-events-none data-expanded:opacity-100",
                      ),
                      toast,
                    })
                    .children(
                      h.div.class("flex min-w-0 flex-1 gap-2").children(
                        (icon !== undefined || toast.type === "loading") &&
                          h.div
                            .attr("data-slot", "toast-icon")
                            .class(
                              "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&>svg]:h-lh [&>svg]:w-4",
                            )
                            .children(
                              (icon === undefined
                                ? Spinner(h).attr("class", "opacity-80")
                                : Icon(h, icon)
                              ).attr(
                                "class",
                                "in-data-[type=error]:text-destructive in-data-[type=info]:text-info in-data-[type=success]:text-success in-data-[type=warning]:text-warning",
                              ),
                            ),
                        h.div.class("flex min-w-0 flex-1 flex-col gap-0.5").children(
                          toastProvider
                            .title({
                              element: slot(h.div, "toast-title", "font-medium"),
                              toast,
                            })
                            .children(toast.title),
                          toastProvider
                            .description({
                              element: slot(h.div, "toast-description", "text-muted-foreground"),
                              toast,
                            })
                            .children(toast.description),
                        ),
                      ),
                      extra?.dismissLabel !== undefined &&
                        Button(h, {
                          element: toastProvider.close({
                            element: h.button.attr("data-slot", "toast-close"),
                            toast,
                          }),
                          size: "xs",
                          variant: "ghost",
                        })
                          .class("[-webkit-app-region:no-drag]")
                          .children(extra.dismissLabel),
                      extra?.action !== undefined &&
                        Button(h, {
                          element: toastProvider.action({
                            element: h.button.attr("data-slot", "toast-action"),
                            toast,
                          }),
                          size: "xs",
                        })
                          .class("[-webkit-app-region:no-drag]")
                          .on("click", extra.action.onClick)
                          .children(extra.action.label),
                    ),
                );
            }),
          ),
      ),
  });
};
