import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const ACKNOWLEDGED_KEY = "store.acknowledged-rejections";
const MAX_ACKNOWLEDGED = 16;

const Acknowledged = Schema.Array(Schema.String);

const RejectionAcknowledgementsMessage = UiSchema.TaggedEnum({
  CompletedLoadAcknowledged: { keys: Acknowledged },
  RequestedAcknowledgeRejection: { key: Schema.String },
});

export const RejectionAcknowledgementsRequests = RejectionAcknowledgementsMessage;

export class LoadAcknowledged extends Command.Service<LoadAcknowledged>()(
  "workspace/LoadAcknowledged",
  { success: RejectionAcknowledgementsMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Acknowledged);
      return () =>
        store.get(ACKNOWLEDGED_KEY).pipe(
          Effect.map(Option.getOrElse((): ReadonlyArray<string> => [])),
          Effect.orElseSucceed((): ReadonlyArray<string> => []),
          Effect.map((keys) =>
            RejectionAcknowledgementsMessage.CompletedLoadAcknowledged({ keys }),
          ),
        );
    }),
  );
}

export class SaveAcknowledged extends Command.Service<SaveAcknowledged>()(
  "workspace/SaveAcknowledged",
  { args: { keys: Acknowledged } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Acknowledged);
      return ({ keys }) => Effect.ignore(store.set(ACKNOWLEDGED_KEY, keys));
    }),
  );
}

export const RejectionAcknowledgements = Html.component({
  name: "RejectionAcknowledgements",
  model: Schema.Struct({ keys: Acknowledged }),
  message: RejectionAcknowledgementsMessage,
  shares: {
    value: ({ model }) => model.keys,
    schema: Acknowledged,
    receives: ["RequestedAcknowledgeRejection"],
  },
  restore: false,
}).make({
  init: ($) => $.set({ keys: [] }).run(LoadAcknowledged.make()),
  update: ($, message) =>
    RejectionAcknowledgementsMessage.match(message, {
      CompletedLoadAcknowledged: ({ keys }) =>
        $.evolve({ keys: (current) => Arr.union(keys, current) }),
      RequestedAcknowledgeRejection: ({ key }) => {
        if ($.model.keys.includes(key)) return $.model;
        const keys = [...$.model.keys, key].slice(-MAX_ACKNOWLEDGED);
        return $.evolve({ keys }).run(SaveAcknowledged.make({ keys }));
      },
    }),
});
