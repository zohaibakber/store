import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { schemaStore } from "@/lib/kv";

const ACKNOWLEDGED_KEY = "store.acknowledged-rejections";
const MAX_ACKNOWLEDGED = 16;

const Acknowledged = Schema.Array(Schema.String);

const RejectionAcknowledgementsMessage = UiSchema.TaggedEnum({
  CompletedLoadAcknowledged: { keys: Acknowledged },
  RequestedAcknowledgeRejection: { key: Schema.String },
});

export const RejectionAcknowledgementsRequests = RejectionAcknowledgementsMessage;

class LoadAcknowledged extends Command.Service<LoadAcknowledged>()("workspace/LoadAcknowledged", {
  success: RejectionAcknowledgementsMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(Acknowledged),
      (store) => () =>
        store
          .readOr(ACKNOWLEDGED_KEY, [])
          .pipe(
            Effect.map((keys) =>
              RejectionAcknowledgementsMessage.CompletedLoadAcknowledged({ keys }),
            ),
          ),
    ),
  );
}

class SaveAcknowledged extends Command.Service<SaveAcknowledged>()("workspace/SaveAcknowledged", {
  args: { keys: Acknowledged },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      schemaStore(Acknowledged),
      (store) =>
        ({ keys }) =>
          store.write(ACKNOWLEDGED_KEY, keys),
    ),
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
  update: {
    CompletedLoadAcknowledged: ($, { keys }) =>
      $.evolve({ keys: (current) => Arr.union(keys, current) }),
    RequestedAcknowledgeRejection: ($, { key }) => {
      if ($.model.keys.includes(key)) return $.model;
      const keys = [...$.model.keys, key].slice(-MAX_ACKNOWLEDGED);
      return $.evolve({ keys }).run(SaveAcknowledged.make({ keys }));
    },
  },
});

export const RejectionAcknowledgementsCommands = [
  LoadAcknowledged.layer,
  SaveAcknowledged.layer,
] as const;
