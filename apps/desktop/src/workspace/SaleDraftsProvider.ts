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
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { applySaleDraftChange, SaleDraftChange } from "@/domain/SaleDraftChange";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { formatCount } from "@/lib/format";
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

const SALE_DRAFTS_STORAGE_MESSAGE = "Open sales could not be saved on this device.";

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
  CompletedLoadSaleDrafts: {
    owner: Schema.String,
    drafts: SaleDrafts,
    spareId: InvoiceId,
    unreadable: Schema.Boolean,
  },
  FailedSaveSaleDrafts: {},
  FailedReleaseSaleDrafts: {},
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

const draftsKey = (key: string) => `${SALE_DRAFTS_KEY}${key}`;

const storedMemberKeys = (store: KeyValueStore.KeyValueStore, workspace: string) => {
  const members = draftsKey(saleDraftMemberKeyPrefix(workspace));
  return store.keys.pipe(
    Effect.map((keys) =>
      keys.filter((key) => key.startsWith(members)).map((key) => key.slice(SALE_DRAFTS_KEY.length)),
    ),
  );
};

const draftsStore = Effect.map(KeyValueStore.KeyValueStore, (store) => {
  const drafts = KeyValueStore.toSchemaStore(store, SaleDrafts);
  return {
    store,
    read: (key: string) => drafts.get(draftsKey(key)).pipe(Effect.map(Option.getOrUndefined)),
    write: (key: string, value: SaleDrafts) => drafts.set(draftsKey(key), value),
  };
});

const logFailure =
  (event: string) =>
  (failure: { readonly _tag: string }): Effect.Effect<void> =>
    Effect.logWarning(event).pipe(Effect.annotateLogs({ reason: failure._tag }));

class LoadSaleDrafts extends Command.Service<LoadSaleDrafts>()("workspace/LoadSaleDrafts", {
  args: { workspace: Schema.String, member: Schema.NullOr(StaffMember) },
  success: SaleDraftsProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { read, write } = yield* draftsStore;
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      const blank = Effect.map(newSaleId, initialSaleDrafts);
      const adopt = Effect.fnUntraced(function* (
        owner: string,
        workspace: string,
        own: SaleDrafts,
      ) {
        const unowned = yield* read(workspace);
        const adopted = unowned === undefined ? own : adoptSaleDrafts(own, unowned);
        if (adopted === own) return own;
        yield* write(owner, adopted);
        yield* write(workspace, yield* blank);
        return adopted;
      });
      return Effect.fnUntraced(function* ({
        workspace,
        member,
      }: {
        readonly workspace: string;
        readonly member: StaffMemberType | null;
      }) {
        const owner = ownerKeyOf(workspace, member);
        const stored = yield* read(owner).pipe(
          Effect.map((value) => ({ value, unreadable: false })),
          Effect.catch((failure) =>
            logFailure("sale_drafts.read_failed")(failure).pipe(
              Effect.as({ value: undefined, unreadable: true }),
            ),
          ),
        );
        const own = stored.value ?? (yield* blank);
        const drafts =
          member?.role === "owner" && !stored.unreadable
            ? yield* adopt(owner, workspace, own).pipe(
                Effect.catch((failure) =>
                  logFailure("sale_drafts.adopt_failed")(failure).pipe(Effect.as(own)),
                ),
              )
            : own;
        return SaleDraftsProviderMessage.CompletedLoadSaleDrafts({
          owner,
          drafts,
          spareId: yield* newSaleId,
          unreadable: stored.unreadable,
        });
      });
    }),
  );
}

class GenerateSaleDraftId extends Command.Service<GenerateSaleDraftId>()(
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

class SaveSaleDrafts extends Command.Service<SaveSaleDrafts>()("workspace/SaveSaleDrafts", {
  args: { owner: Schema.String, drafts: SaleDrafts },
  success: Schema.Union([SaleDraftsProviderMessage, Component.Noop]),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { write } = yield* draftsStore;
      return ({ owner, drafts }) =>
        write(owner, drafts).pipe(
          Effect.as(Component.noop),
          Effect.catch((failure) =>
            logFailure("sale_drafts.save_failed")(failure).pipe(
              Effect.as(SaleDraftsProviderMessage.FailedSaveSaleDrafts()),
            ),
          ),
        );
    }),
  );
}

export class ClearSaleDrafts extends Command.Service<ClearSaleDrafts>()(
  "workspace/ClearSaleDrafts",
  { args: { workspace: Schema.String } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { store, write } = yield* draftsStore;
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return ({ workspace }) =>
        storedMemberKeys(store, workspace).pipe(
          Effect.flatMap((members) =>
            Effect.forEach(
              [workspace, ...members],
              (key) => Effect.flatMap(newSaleId, (id) => write(key, initialSaleDrafts(id))),
              { discard: true },
            ),
          ),
          Effect.catch(logFailure("sale_drafts.clear_failed")),
        );
    }),
  );
}

class LoadParkedSaleDrafts extends Command.Service<LoadParkedSaleDrafts>()(
  "workspace/LoadParkedSaleDrafts",
  {
    args: { workspace: Schema.String, members: Schema.Array(StaffMember) },
    success: SaleDraftsProviderMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { read } = yield* draftsStore;
      return ({ workspace, members }) =>
        Effect.forEach(members, (member) =>
          read(saleDraftOwnerKey(workspace, member.id)).pipe(
            Effect.map((stored) => (stored === undefined ? [] : heldSaleDrafts(stored))),
            Effect.catch((failure) =>
              logFailure("sale_drafts.read_parked_failed")(failure).pipe(
                Effect.as<ReadonlyArray<SaleDraft>>([]),
              ),
            ),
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

class TakeOverSaleDraft extends Command.Service<TakeOverSaleDraft>()(
  "workspace/TakeOverSaleDraft",
  {
    args: { workspace: Schema.String, from: StaffMember, id: InvoiceId },
    success: SaleDraftsProviderMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const inventory = yield* InventoryWorkspace;
      const { read, write } = yield* draftsStore;
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      const failed = (message: string) =>
        SaleDraftsProviderMessage.FailedTakeOverSaleDraft({ message });
      return Effect.fnUntraced(
        function* ({
          workspace,
          from,
          id,
        }: {
          readonly workspace: string;
          readonly from: StaffMemberType;
          readonly id: InvoiceId;
        }) {
          const key = saleDraftOwnerKey(workspace, from.id);
          const source = yield* read(key);
          const draft = source && heldSaleDrafts(source).find((held) => held.id === id);
          if (source === undefined || draft === undefined) {
            return SaleDraftsProviderMessage.MissedTakeOverSaleDraft();
          }
          yield* write(key, closeSaleDraft(source, id, yield* newSaleId));
          return yield* inventory
            .command((store) => store("HandOverDraft", { draftId: id, from: from.id }))
            .pipe(
              Effect.as(SaleDraftsProviderMessage.CompletedTakeOverSaleDraft({ from, draft })),
              Effect.catch((failure) =>
                write(key, source).pipe(
                  Effect.catch(logFailure("sale_drafts.takeover_restore_failed")),
                  Effect.as(failed(failureCopy(failure))),
                ),
              ),
            );
        },
        Effect.catch((failure) =>
          logFailure("sale_drafts.takeover_failed")(failure).pipe(
            Effect.as(failed(SALE_DRAFTS_STORAGE_MESSAGE)),
          ),
        ),
      );
    }),
  );
}

class ReleaseSaleDrafts extends Command.Service<ReleaseSaleDrafts>()(
  "workspace/ReleaseSaleDrafts",
  { args: { workspace: Schema.String }, success: SaleDraftsProviderMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { store, read, write } = yield* draftsStore;
      const newSaleId = saleIdFrom(yield* SecureRandom.SecureRandom);
      return Effect.fnUntraced(
        function* ({ workspace }: { readonly workspace: string }) {
          let unowned = (yield* read(workspace)) ?? initialSaleDrafts(yield* newSaleId);
          let dropped = 0;
          const released: Array<string> = [];
          for (const key of yield* storedMemberKeys(store, workspace)) {
            const member = yield* read(key);
            for (const draft of member === undefined ? [] : heldSaleDrafts(member)) {
              const next = receiveSaleDraft(unowned, draft);
              if (next === unowned) dropped += 1;
              unowned = next;
            }
            released.push(key);
          }
          yield* write(workspace, unowned);
          for (const key of released) yield* write(key, initialSaleDrafts(yield* newSaleId));
          return SaleDraftsProviderMessage.CompletedReleaseSaleDrafts({ dropped });
        },
        Effect.catch((failure) =>
          logFailure("sale_drafts.release_failed")(failure).pipe(
            Effect.as(SaleDraftsProviderMessage.FailedReleaseSaleDrafts()),
          ),
        ),
      );
    }),
  );
}

export const SaleDraftsProvider = Html.component({
  name: "SaleDraftsProvider",
  props: Schema.Struct({ workspace: Schema.String }),
  model: Schema.Struct({
    owner: Schema.NullOr(Schema.String),
    staffSignature: Schema.NullOr(Schema.String),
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
    $.set({
      owner: null,
      staffSignature: null,
      drafts: null,
      spareId: null,
      searchFocus: 0,
      parked: [],
      taking: null,
    }),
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
        const nextOwner = ownerKeyOf($.props.workspace, member);
        const memberKeys = members.map((other) => ownerKeyOf($.props.workspace, other));
        const signature = `${nextOwner}\0${memberKeys.join("\0")}`;
        if (signature === $.model.staffSignature) return $.model;
        const parked = LoadParkedSaleDrafts.make({ workspace: $.props.workspace, members });
        const step = $.evolve({ staffSignature: signature });
        return nextOwner === owner
          ? step.run(parked)
          : step.run(LoadSaleDrafts.make({ workspace: $.props.workspace, member }), parked);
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
                title: `${formatCount(dropped, "held sale")} could not be kept.`,
              }),
            );
      },
      CompletedLoadSaleDrafts: (loaded) => {
        const step = $.evolve({
          owner: loaded.owner,
          drafts: loaded.drafts,
          spareId: loaded.spareId,
        });
        return loaded.unreadable
          ? step.send(
              ToastProvider,
              Toast.warning({
                id: "sale-drafts-unreadable",
                title: "Open sales saved on this device could not be read.",
              }),
            )
          : step;
      },
      FailedSaveSaleDrafts: () =>
        $.send(
          ToastProvider,
          Toast.error({ id: "sale-drafts-save-failed", title: SALE_DRAFTS_STORAGE_MESSAGE }),
        ),
      FailedReleaseSaleDrafts: () =>
        $.send(
          ToastProvider,
          Toast.error({
            id: "sale-drafts-release-failed",
            title: "Held sales could not be released.",
          }),
        ),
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

export const SaleDraftsCommands = [
  LoadSaleDrafts.layer,
  GenerateSaleDraftId.layer,
  LoadParkedSaleDrafts.layer,
  TakeOverSaleDraft.layer,
  ReleaseSaleDrafts.layer,
  SaveSaleDrafts.layer,
  ClearSaleDrafts.layer,
] as const;
