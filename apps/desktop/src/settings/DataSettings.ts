import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { FrameCard } from "@/components/FrameCard";
import { BackupSettings } from "@/settings/BackupSettings";
import { PublishSettings } from "@/settings/PublishSettings";

export const DataSettings = Html.component({
  name: "DataSettings",
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    FrameCard(h, {
      title: "Data on this device",
      children: [
        h.div.children(
          PublishSettings(h, { key: "publish" }),
          BackupSettings(h, { key: "backup" }),
        ),
      ],
    }),
});
