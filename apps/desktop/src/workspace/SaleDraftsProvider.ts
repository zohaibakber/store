import {
  decodeInvoiceId,
  formatInvoiceNumber,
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
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { applySaleDraftChange, SaleDraftChange } from "@/domain/SaleDraftChange";
import { failureSurface } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import {
  adoptSaleDrafts,
  canOpenSaleDraft,
  closeSaleDraft,
  heldSaleDrafts,
  initialSaleDrafts,
  MAX_SALE_DRAFTS,
  openSaleDraft,
  otherSaleDraftOwners,
  receiveSaleDraft,
  saleDraftLabel,
  saleDraftMemberKeyPrefix,
  saleDraftOwnerKey,
  SaleDraft,
  SaleDrafts,
} from "@/lib/sale-drafts";
import { Toast, ToastProvider } from "@/ui/Toast";
import { WorkspaceStatus } from "@/workspace/WorkspaceStatus";

const SALE_DRAFTS_KEY = "store.sale-drafts.";

export const SALE_DRAFT_LIMIT_MESSAGE = `${MAX_SALE_DRAFTS} sales are open. Complete or discard one first.`;

const saleIdFrom = (random: SecureRandom.SecureRandom["Service"]) =>
  Effect.map(random.uuidV4(), decodeInvoiceId);

export const ParkedSaleDrafts = Schema.Struct({
  member: StaffMember,
  drafts: Schema.Array(SaleDraft),
});
export type ParkedSaleDrafts = typeof ParkedSaleDrafts.Type;

export const SaleDraftsProviderMessage = UiSchema.TaggedEnum({
  ChangedWorkspaceStatus: { staff: Schema.Option(StaffState) },
  CompletedLoadParkedSaleDrafts: { parked: Schema.Array(ParkedSaleDrafts) },
  CompletedTakeOverSaleDraft: { from: StaffMember, draft: SaleDraft },
  MissedTakeOverSaleDraft: {},
  FailedTakeOverSaleDraft: { message: Schema.String },
  CompletedReleaseSaleDrafts: { dropped: Schema.Natural },
  RequestedTakeOverSaleDraft: { from: StaffMember, id: InvoiceId },
  RequestedDropRecordedSaleDraft: { id: InvoiceId, invoiceNumber: Schema.Number },
  RequestedReleaseSaleDrafts: {},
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

const storedMemberKeys = (store: KeyValueStore.KeyValueStore, workspace: string) => {
  const members = `${SALE_DRAFTS_KEY}${saleDraftMemberKeyPrefix(workspace)}`;
  return store.keys.pipe(
    Effect.map((keys) =>
      keys.filter((key) => key.startsWith(members)).map((key) => key.slice(SALE_DRAFTS_KEY.length)),
    ),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  );
};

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
  { success: SaleDraftsProviderMessage },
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
  { args: { workspace: Schema.String } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      const drafts = KeyValueStore.toSchemaStore(store, SaleDrafts);
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return ({ workspace }) =>
        storedMemberKeys(store, workspace).pipe(
          Effect.flatMap((members) =>
            Effect.forEach(
              [workspace, ...members],
              (key) =>
                Effect.flatMap(newSaleId, (id) =>
                  Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${key}`, initialSaleDrafts(id))),
                ),
              { discard: true },
            ),
          ),
        );
    }),
  );
}

export class LoadParkedSaleDrafts extends Command.Service<LoadParkedSaleDrafts>()(
  "workspace/LoadParkedSaleDrafts",
  {
    args: { workspace: Schema.String, members: Schema.Array(StaffMember) },
    success: SaleDraftsProviderMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const drafts = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SaleDrafts);
      return ({ workspace, members }) =>
        Effect.forEach(members, (member) =>
          drafts.get(`${SALE_DRAFTS_KEY}${saleDraftOwnerKey(workspace, member.id)}`).pipe(
            Effect.map(Option.map(heldSaleDrafts)),
            Effect.map(Option.getOrElse((): ReadonlyArray<SaleDraft> => [])),
            Effect.orElseSucceed((): ReadonlyArray<SaleDraft> => []),
            Effect.map((held) => ({ member, drafts: held })),
          ),
        ).pipe(
          Effect.map((all) =>
            SaleDraftsProviderMessage.CompletedLoadParkedSaleDrafts({
              parked: all.filter((entry) => entry.drafts.length > 0),
            }),
          ),
        );
    }),
  );
}

export class TakeOverSaleDraft extends Command.Service<TakeOverSaleDraft>()(
  "workspace/TakeOverSaleDraft",
  {
    args: { workspace: Schema.String, from: StaffMember, id: InvoiceId },
    success: SaleDraftsProviderMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const inventory = yield* InventoryWorkspace;
      const drafts = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, SaleDrafts);
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return ({ workspace, from, id }) => {
        const key = `${SALE_DRAFTS_KEY}${saleDraftOwnerKey(workspace, from.id)}`;
        const parked = drafts.get(key).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.orElseSucceed(() => undefined),
        );
        return Effect.gen(function* () {
          const source = yield* parked;
          const draft = source && heldSaleDrafts(source).find((held) => held.id === id);
          if (source === undefined || draft === undefined) {
            return SaleDraftsProviderMessage.MissedTakeOverSaleDraft();
          }
          yield* inventory.command((store) =>
            store("HandOverDraft", { draftId: id, from: from.id }),
          );
          yield* Effect.ignore(drafts.set(key, closeSaleDraft(source, id, yield* newSaleId)));
          return SaleDraftsProviderMessage.CompletedTakeOverSaleDraft({ from, draft });
        }).pipe(
          Effect.catch((failure) =>
            Effect.succeed(
              SaleDraftsProviderMessage.FailedTakeOverSaleDraft({
                message: failureSurface(failure).message,
              }),
            ),
          ),
        );
      };
    }),
  );
}

export class ReleaseSaleDrafts extends Command.Service<ReleaseSaleDrafts>()(
  "workspace/ReleaseSaleDrafts",
  { args: { workspace: Schema.String }, success: SaleDraftsProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      const drafts = KeyValueStore.toSchemaStore(store, SaleDrafts);
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      const read = (key: string) =>
        drafts.get(`${SALE_DRAFTS_KEY}${key}`).pipe(
          Effect.map(Option.getOrUndefined),
          Effect.orElseSucceed(() => undefined),
        );
      return ({ workspace }) =>
        Effect.gen(function* () {
          let unowned = (yield* read(workspace)) ?? initialSaleDrafts(yield* newSaleId);
          let dropped = 0;
          for (const key of yield* storedMemberKeys(store, workspace)) {
            const member = yield* read(key);
            for (const draft of member === undefined ? [] : heldSaleDrafts(member)) {
              const next = receiveSaleDraft(unowned, draft);
              if (next === unowned) dropped += 1;
              unowned = next;
            }
            yield* Effect.ignore(
              drafts.set(`${SALE_DRAFTS_KEY}${key}`, initialSaleDrafts(yield* newSaleId)),
            );
          }
          yield* Effect.ignore(drafts.set(`${SALE_DRAFTS_KEY}${workspace}`, unowned));
          return SaleDraftsProviderMessage.CompletedReleaseSaleDrafts({ dropped });
        });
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
    parked: Schema.Array(ParkedSaleDrafts),
    taking: Schema.NullOr(InvoiceId),
  }),
  message: SaleDraftsProviderMessage,
  shares: {
    value: ({ model }) => ({
      drafts: model.drafts,
      searchFocus: model.searchFocus,
      parked: model.parked,
      taking: model.taking,
    }),
    schema: Schema.Struct({
      drafts: Schema.NullOr(SaleDrafts),
      searchFocus: Schema.Natural,
      parked: Schema.Array(ParkedSaleDrafts),
      taking: Schema.NullOr(InvoiceId),
    }),
    receives: [
      "RequestedTakeOverSaleDraft",
      "RequestedDropRecordedSaleDraft",
      "RequestedReleaseSaleDrafts",
      "RequestedOpenSaleDraft",
      "RequestedResumeSaleDraft",
      "RequestedDiscardSaleDraft",
      "RequestedChangeSaleDrafts",
      "RequestedFocusSaleSearch",
    ],
  },
  reads: {
    status: {
      provider: WorkspaceStatus,
      onChange: ({ staff }) => SaleDraftsProviderMessage.ChangedWorkspaceStatus({ staff }),
    },
  },
  restore: false,
}).make({
  init: ($) =>
    $.set({ owner: null, drafts: null, spareId: null, searchFocus: 0, parked: [], taking: null }),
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
            SaveSaleDrafts.make({ owner, drafts: next }),
            ...(consumesSpare ? [GenerateSaleDraftId.make()] : []),
          );
    return SaleDraftsProviderMessage.match(message, {
      ChangedWorkspaceStatus: ({ staff }) => {
        const member = memberOf(staff);
        const members = otherSaleDraftOwners($.props.workspace, Option.getOrUndefined(staff)).map(
          (other) => other.member,
        );
        const parked = LoadParkedSaleDrafts.make({ workspace: $.props.workspace, members });
        return ownerKeyOf($.props.workspace, member) === owner
          ? $.run(parked)
          : $.run(LoadSaleDrafts.make({ workspace: $.props.workspace, member }), parked);
      },
      CompletedLoadParkedSaleDrafts: ({ parked }) => $.evolve({ parked }),
      RequestedTakeOverSaleDraft: ({ from, id }) => {
        if (drafts === null || $.model.taking !== null) return $.model;
        return canOpenSaleDraft(drafts)
          ? $.evolve({ taking: id }).run(
              TakeOverSaleDraft.make({ workspace: $.props.workspace, from, id }),
            )
          : $.send(
              ToastProvider,
              Toast.info({ id: "sale-draft-limit", title: SALE_DRAFT_LIMIT_MESSAGE }),
            );
      },
      MissedTakeOverSaleDraft: () =>
        $.evolve({ taking: null }).send(
          ToastProvider,
          Toast.info({ id: "sale-draft-gone", title: "That sale is no longer parked." }),
        ),
      FailedTakeOverSaleDraft: ({ message }) =>
        $.evolve({ taking: null }).send(
          ToastProvider,
          Toast.error({ id: "sale-draft-takeover-failed", title: message }),
        ),
      CompletedTakeOverSaleDraft: ({ from, draft }) => {
        const next = drafts === null ? null : receiveSaleDraft(drafts, draft);
        const parked = $.model.parked.flatMap((entry) => {
          const left = entry.drafts.filter((held) => held.id !== draft.id);
          return left.length === 0 ? [] : [{ ...entry, drafts: left }];
        });
        const step = $.evolve({ taking: null, parked });
        if (next === null || next === drafts || owner === null) {
          return step.send(
            ToastProvider,
            Toast.info({ id: "sale-draft-limit", title: SALE_DRAFT_LIMIT_MESSAGE }),
          );
        }
        return step
          .evolve({ drafts: next, searchFocus: (count) => count + 1 })
          .run(SaveSaleDrafts.make({ owner, drafts: next }))
          .send(
            ToastProvider,
            Toast.success({
              id: "sale-draft-taken",
              title: `${saleDraftLabel(draft)} taken over from ${from.name}`,
            }),
          );
      },
      RequestedDropRecordedSaleDraft: ({ id, invoiceNumber }) => {
        const draft = drafts?.drafts.find((open) => open.id === id);
        if (drafts === null || spareId === null || owner === null || draft === undefined) {
          return $.model;
        }
        const customer = draft.customerName.trim();
        const subject = customer ? `The sale for ${customer}` : `Sale ${draft.ordinal}`;
        const closed = closeSaleDraft(drafts, id, spareId);
        return $.evolve({ drafts: closed, spareId: null })
          .run(SaveSaleDrafts.make({ owner, drafts: closed }), GenerateSaleDraftId.make())
          .send(
            ToastProvider,
            Toast.info({
              id: `sale-draft-recorded-${id}`,
              title: `${subject} was already recorded as invoice #${formatInvoiceNumber(invoiceNumber)}`,
            }),
          );
      },
      RequestedReleaseSaleDrafts: () =>
        $.run(ReleaseSaleDrafts.make({ workspace: $.props.workspace })),
      CompletedReleaseSaleDrafts: ({ dropped }) => {
        const reload = $.run(
          LoadSaleDrafts.make({
            workspace: $.props.workspace,
            member: memberOf($.reads.status.staff),
          }),
        );
        return dropped === 0
          ? reload
          : reload.send(
              ToastProvider,
              Toast.warning({
                id: "sale-drafts-released",
                title: `${dropped} held ${dropped === 1 ? "sale" : "sales"} could not be kept.`,
              }),
            );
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
