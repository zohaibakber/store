import type { Html } from "@effect/ui/html";

import { slot } from "@/ui/Slot";

export const Skeleton = <M>(h: Html.H<M>) =>
  slot(
    h.div,
    "skeleton",
    "animate-skeleton rounded-sm [--skeleton-highlight:--alpha(var(--color-white)/64%)] [background:linear-gradient(120deg,transparent_40%,var(--skeleton-highlight),transparent_60%)_var(--color-muted)_0_0/200%_100%_fixed] dark:[--skeleton-highlight:--alpha(var(--color-white)/4%)]",
  );
