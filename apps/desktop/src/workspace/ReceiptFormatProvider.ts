import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

import { DEFAULT_RECEIPT_FORMAT, ReceiptFormat } from "@/lib/receipt-format";

const receiptFormatKey = (workspace: string) => `store.receipt-format.${workspace}`;

const ReceiptFormatProviderMessage = UiSchema.TaggedEnum({
  CompletedLoadReceiptFormat: { format: ReceiptFormat },
  RequestedReceiptFormat: { format: ReceiptFormat },
});

export class LoadReceiptFormat extends Command.Service<LoadReceiptFormat>()(
  "workspace/LoadReceiptFormat",
  { args: { workspace: Schema.String }, success: ReceiptFormatProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const formats = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        ReceiptFormat,
      );
      return ({ workspace }) =>
        formats.get(receiptFormatKey(workspace)).pipe(
          Effect.map(Option.getOrElse(() => DEFAULT_RECEIPT_FORMAT)),
          Effect.orElseSucceed(() => DEFAULT_RECEIPT_FORMAT),
          Effect.map((format) =>
            ReceiptFormatProviderMessage.CompletedLoadReceiptFormat({ format }),
          ),
        );
    }),
  );
}

export class SaveReceiptFormat extends Command.Service<SaveReceiptFormat>()(
  "workspace/SaveReceiptFormat",
  { args: { workspace: Schema.String, format: ReceiptFormat }, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const formats = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        ReceiptFormat,
      );
      return ({ workspace, format }) =>
        Effect.ignore(formats.set(receiptFormatKey(workspace), format));
    }),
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
  update: ($, message) =>
    ReceiptFormatProviderMessage.match(message, {
      CompletedLoadReceiptFormat: ({ format }) => $.evolve({ format, loaded: true }),
      RequestedReceiptFormat: ({ format }) =>
        $.evolve({ format }).run(
          SaveReceiptFormat.make({ workspace: $.props.workspace, format }).pipe(Command.asNoop),
        ),
    }),
  parts: (_, model) => ({ ready: model.loaded }),
});
