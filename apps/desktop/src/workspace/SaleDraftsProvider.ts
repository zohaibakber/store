import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  decodeInvoiceId,
  InvoiceId,
  StaffMember,
  StaffState,
  type StaffMember as StaffMemberType,
} from "@store/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as KeyValueStore from "effect/persistence/KeyValueStore";
import * as Schema from "effect/Schema";

import { applySaleDraftChange, SaleDraftChange } from "@/domain/SaleDraftChange";
import { browserStorage } from "@/inventory/preferences";
import {
  adoptSaleDrafts,
  canOpenSaleDraft,
  closeSaleDraft,
  initialSaleDrafts,
  MAX_SALE_DRAFTS,
  openSaleDraft,
  saleDraftMemberKeyPrefix,
  saleDraftOwnerKey,
  SaleDrafts,
} from "@/lib/sale-drafts";
import { Toast, ToastProvider } from "@/ui/Toast";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SALE_DRAFTS_KEY = "store.sale-drafts.";

export const SALE_DRAFT_LIMIT_MESSAGE = `${MAX_SALE_DRAFTS} sales are open. Complete or discard one first.`;

const saleIdFrom = (random: SecureRandom.SecureRandom["Service"]) =>
  Effect.map(random.uuidV4(), decodeInvoiceId);

export const SaleDraftsProviderMessage = UiSchema.TaggedEnum({
  ChangedWorkspaceStatus: { staff: Schema.Option(StaffState) },
  CompletedLoadSaleDrafts: { owner: Schema.String, drafts: SaleDrafts, spareId: InvoiceId },
  CompletedGenerateSaleDraftId: { spareId: InvoiceId },
  RequestedOpenSaleDraft: {},
  RequestedResumeSaleDraft: { id: InvoiceId },
  RequestedDiscardSaleDraft: { id: InvoiceId },
  RequestedChangeSaleDrafts: { change: SaleDraftChange },
  RequestedFocusSaleSearch: {},
});

const memberOf = (staff: Option.Option<StaffState>): StaffMemberType | null =>
  Option.match(staff, {
    onNone: () => null,
    onSome: (state) => (state._tag === "unlocked" ? state.actor : null),
  });

const ownerKeyOf = (workspace: string, member: StaffMemberType | null) =>
  saleDraftOwnerKey(workspace, member?.id ?? null);

export class LoadSaleDrafts extends Command.Service<LoadSaleDrafts>()("workspace/LoadSaleDrafts", {
  args: { workspace: Schema.String, member: Schema.NullOr(StaffMember) },
  success: SaleDraftsProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const drafts = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SaleDrafts);
      const read = (key: string) =>
        drafts.get(`${SALE_DRAFTS_KEY}${key}`).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.orElseSucceed(() => undefined),
        );
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      const blank = Effect.map(newSaleId, initialSaleDrafts);
      return ({ workspace, member }) =>
        Effect.gen(function* () {
          const owner = ownerKeyOf(workspace, member);
          const own = (yield* read(owner)) ?? (yield* blank);
          const loaded =
            member?.role === "owner"
              ? adoptSaleDrafts(own, (yield* read(workspace)) ?? (yield* blank))
              : own;
          if (loaded !== own) {
            yield* Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${owner}`, loaded));
            yield* Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${workspace}`, yield* blank));
          }
          return SaleDraftsProviderMessage.CompletedLoadSaleDrafts({
            owner,
            drafts: loaded,
            spareId: yield* newSaleId,
          });
        });
    }),
  );
}

export class GenerateSaleDraftId extends Command.Service<GenerateSaleDraftId>()(
  "workspace/GenerateSaleDraftId",
  { args: {}, success: SaleDraftsProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return () =>
        Effect.map(newSaleId, (spareId) =>
          SaleDraftsProviderMessage.CompletedGenerateSaleDraftId({ spareId }),
        );
    }),
  );
}

export class SaveSaleDrafts extends Command.Service<SaveSaleDrafts>()("workspace/SaveSaleDrafts", {
  args: { owner: Schema.String, drafts: SaleDrafts },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const drafts = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SaleDrafts);
      return ({ owner, drafts: next }) =>
        Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${owner}`, next));
    }),
  );
}

export class ClearSaleDrafts extends Command.Service<ClearSaleDrafts>()(
  "workspace/ClearSaleDrafts",
  { args: { workspace: Schema.String }, success: Schema.Void },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const drafts = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SaleDrafts);
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return ({ workspace }) => {
        const members = `${SALE_DRAFTS_KEY}${saleDraftMemberKeyPrefix(workspace)}`;
        const keys = Object.keys(browserStorage() ?? {})
          .filter((key) => key.startsWith(members))
          .map((key) => key.slice(SALE_DRAFTS_KEY.length));
        return Effect.forEach(
          [workspace, ...keys],
          (key) =>
            Effect.flatMap(newSaleId, (id) =>
              Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${key}`, initialSaleDrafts(id))),
            ),
          { discard: true },
        );
      };
    }),
  );
}

export const SaleDraftsProvider = Html.component({
  name: "SaleDraftsProvider",
  props: Schema.Struct({ workspace: Schema.String }),
  model: Schema.Struct({
    owner: Schema.NullOr(Schema.String),
    drafts: Schema.NullOr(SaleDrafts),
    spareId: Schema.NullOr(InvoiceId),
    searchFocus: Schema.Natural,
  }),
  message: SaleDraftsProviderMessage,
  shares: {
    value: ({ model }) => ({ drafts: model.drafts, searchFocus: model.searchFocus }),
    schema: Schema.Struct({
      drafts: Schema.NullOr(SaleDrafts),
      searchFocus: Schema.Natural,
    }),
    receives: [
      "RequestedOpenSaleDraft",
      "RequestedResumeSaleDraft",
      "RequestedDiscardSaleDraft",
      "RequestedChangeSaleDrafts",
      "RequestedFocusSaleSearch",
    ],
  },
  reads: {
    status: {
      owner: WorkspaceStatus,
      onChange: ({ staff }) => SaleDraftsProviderMessage.ChangedWorkspaceStatus({ staff }),
    },
  },
  restore: false,
}).make({
  init: ($) => $.set({ owner: null, drafts: null, spareId: null, searchFocus: 0 }),
  update: ($, message) => {
    const { drafts, owner, spareId } = $.model;
    const refocus = (focus: boolean) => $.model.searchFocus + (focus ? 1 : 0);
    const replace = (next: SaleDrafts, consumesSpare: boolean, focus = false) =>
      owner === null
        ? $.model
        : $.evolve({
            drafts: next,
            searchFocus: refocus(focus),
            spareId: consumesSpare ? null : spareId,
          }).run(
            SaveSaleDrafts.make({ owner, drafts: next }).pipe(Command.asNoop),
            ...(consumesSpare ? [GenerateSaleDraftId.make()] : []),
          );
    return SaleDraftsProviderMessage.match(message, {
      ChangedWorkspaceStatus: ({ staff }) => {
        const member = memberOf(staff);
        const next = ownerKeyOf($.props.workspace, member);
        return next === owner
          ? $.model
          : $.run(LoadSaleDrafts.make({ workspace: $.props.workspace, member }));
      },
      CompletedLoadSaleDrafts: (loaded) =>
        $.evolve({ owner: loaded.owner, drafts: loaded.drafts, spareId: loaded.spareId }),
      CompletedGenerateSaleDraftId: (generated) => $.evolve({ spareId: generated.spareId }),
      RequestedOpenSaleDraft: () => {
        if (drafts === null || spareId === null) return $.model;
        return canOpenSaleDraft(drafts)
          ? replace(openSaleDraft(drafts, spareId), true, true)
          : $.evolve({ searchFocus: refocus(true) }).send(
              ToastProvider,
              Toast.info({ id: "sale-draft-limit", title: SALE_DRAFT_LIMIT_MESSAGE }),
            );
      },
      RequestedResumeSaleDraft: ({ id }) =>
        drafts === null
          ? $.model
          : replace(applySaleDraftChange(drafts, SaleDraftChange.ActivateDraft({ id })), false),
      RequestedDiscardSaleDraft: ({ id }) =>
        drafts === null || spareId === null
          ? $.model
          : replace(closeSaleDraft(drafts, id, spareId), true, true),
      RequestedChangeSaleDrafts: ({ change }) =>
        drafts === null ? $.model : replace(applySaleDraftChange(drafts, change), false),
      RequestedFocusSaleSearch: () => $.evolve({ searchFocus: (count) => count + 1 }),
    });
  },
  parts: (_, model) => ({ ready: model.drafts !== null }),
});
