import * as Schema from "effect/Schema";
import { Html } from "effect/ui/html";

import { BackupSettings } from "@/settings/BackupSettings";
import { PublishSettings } from "@/settings/PublishSettings";
import { Card } from "@/ui/Card";

export const DataSettings = Html.component({
  name: "DataSettings",
  model: Schema.Null,
  message: Schema.Never,
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    Card(h, {
      title: "Data on this device",
      flush: true,
      children: [
        h.div.children(
          PublishSettings(h, { key: "publish" }),
          BackupSettings(h, { key: "backup" }),
        ),
      ],
    }),
});
