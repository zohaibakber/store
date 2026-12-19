import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { schemaStore } from "@/lib/kv";
import { DEFAULT_RECEIPT_FORMAT, ReceiptFormat } from "@/lib/receipt-format";

const receiptFormatKey = (workspace: string) => `store.receipt-format.${workspace}`;

export const ReceiptFormatProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadReceiptFormat: { format: ReceiptFormat },
  RequestedReceiptFormat: { format: ReceiptFormat },
});

class LoadReceiptFormat extends Command.Service<LoadReceiptFormat>()(
  "workspace/LoadReceiptFormat",
  { args: { workspace: Schema.String }, success: ReceiptFormatProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(ReceiptFormat),
      (formats) =>
        ({ workspace }) =>
          formats
            .readOr(receiptFormatKey(workspace), DEFAULT_RECEIPT_FORMAT)
            .pipe(
              Effect.map((format) =>
                ReceiptFormatProviderMessage.CompletedLoadReceiptFormat({ format }),
              ),
            ),
    ),
  );
}

class SaveReceiptFormat extends Command.Service<SaveReceiptFormat>()(
  "workspace/SaveReceiptFormat",
  { args: { workspace: Schema.String, format: ReceiptFormat } },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(ReceiptFormat),
      (formats) =>
        ({ workspace, format }) =>
          formats.write(receiptFormatKey(workspace), format),
    ),
  );
}

export const ReceiptFormatProvider = Html.component({
  name: "ReceiptFormatProvider",
  props: Schema.Struct({ workspace: Schema.String }),
  model: Schema.Struct({ format: ReceiptFormat, loaded: Schema.Boolean }),
  message: ReceiptFormatProviderMessage,
  shares: {
    value: ({ model }) => model.format,
    schema: ReceiptFormat,
    receives: ["RequestedReceiptFormat"],
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ format: DEFAULT_RECEIPT_FORMAT, loaded: false }).run(
      LoadReceiptFormat.make({ workspace: $.props.workspace }),
    ),
  update: {
    CompletedLoadReceiptFormat: ($, { format }) => $.evolve({ format, loaded: true }),
    RequestedReceiptFormat: ($, { format }) =>
      $.evolve({ format }).run(SaveReceiptFormat.make({ workspace: $.props.workspace, format })),
  },
  parts: (_, model) => ({ ready: model.loaded }),
});

export const ReceiptFormatCommands = [LoadReceiptFormat.layer, SaveReceiptFormat.layer] as const;
