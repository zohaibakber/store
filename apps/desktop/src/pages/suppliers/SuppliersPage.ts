import { Command, Component, Head, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import {
  Add01Icon,
  Delete02Icon,
  PencilEdit02Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import { SupplierId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { DetailLoadError } from "@/components/DetailLoadError";
import { Icon } from "@/components/Icon";
import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import { replicaTags } from "@/domain/ReplicaTags";
import { titleOf } from "@/domain/RouteMeta";
import { failureSurface } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { EMPTY } from "@/lib/format";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { SaveSupplier, SupplierSheet } from "@/suppliers/SupplierSheet";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";
import { Frame } from "@/ui/Frame";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

const SuppliersPageMessage = UiSchema.TaggedEnum({
  ClickedAddSupplier: {},
  ClickedEditSupplier: { id: SupplierId },
  ClickedDeleteSupplier: { id: SupplierId },
  RequestedCloseSheet: {},
  SavedSupplier: {},
  RequestedCloseDeleteDialog: {},
  ClickedConfirmDelete: { id: SupplierId, name: Schema.String },
  SucceededDeleteSupplier: { name: Schema.String },
  FailedDeleteSupplier: { message: Schema.String },
});

class DeleteSupplier extends Command.Service<DeleteSupplier>()("suppliers/DeleteSupplier", {
  args: { id: SupplierId, name: Schema.String },
  success: SuppliersPageMessage,
  invalidates: () => replicaTags(entityKey("supplier")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ id, name }) =>
          command((store) => store("DeleteSupplier", { id })).pipe(
            Effect.match({
              onFailure: (failure) =>
                SuppliersPageMessage.FailedDeleteSupplier({
                  message: failureSurface(failure).message,
                }),
              onSuccess: () => SuppliersPageMessage.SucceededDeleteSupplier({ name }),
            }),
          ),
    ),
  );
}

const normalized = (name: string) => name.trim().toLocaleLowerCase();

const SheetState = Schema.Struct({ editing: Schema.NullOr(SupplierId) });

export const SuppliersPageNoDeps = Html.component({
  name: "SuppliersPage",
  props: Schema.Struct({ route: AppRoute.subset(["Suppliers"]) }),
  model: Schema.Struct({
    sheet: Schema.NullOr(SheetState),
    deleting: Schema.NullOr(SupplierId),
  }),
  message: SuppliersPageMessage,
  reads: { session: SessionProvider },
  queries: {
    suppliers: { query: Suppliers, args: () => ({}) },
    activity: { query: SyncActivity, args: () => ({}) },
  },
}).make({
  init: () => ({ sheet: null, deleting: null }),
  update: ($, message) =>
    SuppliersPageMessage.match(message, {
      ClickedAddSupplier: () => $.evolve({ sheet: { editing: null } }),
      ClickedEditSupplier: ({ id }) => $.evolve({ sheet: { editing: id } }),
      ClickedDeleteSupplier: ({ id }) => $.evolve({ deleting: id }),
      RequestedCloseSheet: () => $.evolve({ sheet: null }),
      SavedSupplier: () => $.evolve({ sheet: null }),
      RequestedCloseDeleteDialog: () => $.evolve({ deleting: null }),
      ClickedConfirmDelete: ({ id, name }) =>
        $.evolve({ deleting: null }).run(DeleteSupplier.make({ id, name })),
      SucceededDeleteSupplier: ({ name }) =>
        $.send(ToastProvider, Toast.success({ id: "supplier-deleted", title: `${name} deleted` })),
      FailedDeleteSupplier: ({ message }) =>
        $.send(ToastProvider, Toast.error({ id: "supplier-delete-failed", title: message })),
    }),
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h, model) =>
    AsyncResult.match(h.queries.suppliers, {
      onInitial: () => h.div.attr("aria-busy", "true"),
      onFailure: ({ cause }) => DetailLoadError(h, { error: cause, subject: "suppliers" }),
      onSuccess: ({ value: suppliers }) => {
        const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
        const sheetKey: string = model.sheet?.editing ?? "new";
        const editingSupplier =
          model.sheet?.editing == null
            ? null
            : (suppliers.find((supplier) => supplier.id === model.sheet?.editing) ?? null);
        const deleting = suppliers.find((supplier) => supplier.id === model.deleting);
        const addButton = () =>
          Button(h, { size: "sm" })
            .disabled(gate.blocked)
            .on("click", SuppliersPageMessage.ClickedAddSupplier())
            .children(Icon(h, Add01Icon).attr("aria-hidden", "true"), "Add supplier");
        return PageLayout(h).children(
          PageToolbar(h).children(
            PageHeading(h).class("me-auto").children("Suppliers"),
            addButton(),
          ),
          PurchasingGateNotice(h, gate),
          Frame(h)
            .class("w-full")
            .children(
              suppliers.length === 0
                ? Empty(h).children(
                    EmptyHeader(h).children(
                      EmptyMedia(h, { variant: "icon" }).children(
                        Icon(h, UserMultipleIcon).attr("aria-hidden", "true"),
                      ),
                      EmptyTitle(h).children("No suppliers yet"),
                      EmptyDescription(h).children(
                        "Add the wholesalers and distributors you buy from, then send them purchase orders.",
                      ),
                    ),
                    EmptyContent(h).children(addButton()),
                  )
                : Table(h, { variant: "card" })
                    .class("table-fixed")
                    .children(
                      TableHeader(h).children(
                        TableRow(h).children(
                          TableHead(h).class("w-72").children("Name"),
                          TableHead(h).class("w-48").children("WhatsApp number"),
                          TableHead(h).children("Note"),
                          TableHead(h)
                            .class("w-24")
                            .children(h.span.class("sr-only").children("Actions")),
                        ),
                      ),
                      TableBody(h).children(
                        suppliers.map((supplier) =>
                          TableRow(h)
                            .key(supplier.id)
                            .children(
                              TableCell(h)
                                .class("max-w-0")
                                .children(
                                  h.span
                                    .attr("title", supplier.name)
                                    .class("block truncate leading-tight font-medium")
                                    .children(supplier.name),
                                ),
                              TableCell(h).children(
                                h.span
                                  .class(
                                    supplier.phone
                                      ? "tabular-nums"
                                      : "text-muted-foreground tabular-nums",
                                  )
                                  .children(supplier.phone ?? EMPTY),
                              ),
                              TableCell(h)
                                .class("max-w-0")
                                .children(
                                  h.span
                                    .attr("title", supplier.note ?? undefined)
                                    .class("block truncate text-muted-foreground")
                                    .children(supplier.note ?? EMPTY),
                                ),
                              TableCell(h).children(
                                h.div.class("-my-1 flex justify-end gap-1").children(
                                  Tooltip(h, {
                                    key: `edit-${supplier.id}`,
                                    props: {},
                                    view: (tooltip) =>
                                      h.span.class("contents").children(
                                        tooltip
                                          .trigger(
                                            Button(h, { size: "icon-xs", variant: "ghost" })
                                              .attr("aria-label", `Edit ${supplier.name}`)
                                              .disabled(gate.blocked)
                                              .on(
                                                "click",
                                                SuppliersPageMessage.ClickedEditSupplier({
                                                  id: supplier.id,
                                                }),
                                              ),
                                          )
                                          .children(
                                            Icon(h, PencilEdit02Icon).attr("aria-hidden", "true"),
                                          ),
                                        TooltipPopup(h, tooltip, { children: ["Edit"] }),
                                      ),
                                  }),
                                  Button(h, { size: "icon-xs", variant: "ghost" })
                                    .attr("aria-label", `Delete ${supplier.name}`)
                                    .disabled(gate.blocked)
                                    .on(
                                      "click",
                                      SuppliersPageMessage.ClickedDeleteSupplier({
                                        id: supplier.id,
                                      }),
                                    )
                                    .children(Icon(h, Delete02Icon).attr("aria-hidden", "true")),
                                ),
                              ),
                            ),
                        ),
                      ),
                    ),
            ),
          model.sheet !== null &&
            SupplierSheet(h, {
              key: sheetKey,
              props: {
                initialSupplier: editingSupplier,
                taken: suppliers.map((supplier) => normalized(supplier.name)),
              },
              onEmit: {
                RequestedClose: () => SuppliersPageMessage.RequestedCloseSheet(),
                Saved: () => SuppliersPageMessage.SavedSupplier(),
              },
            }),
          AlertDialog(h, {
            key: "delete",
            props: { open: deleting !== undefined },
            onEmit: {
              RequestedOpen: () => undefined,
              RequestedClose: () => SuppliersPageMessage.RequestedCloseDeleteDialog(),
              Settled: () => undefined,
            },
            view: (alertDialog) =>
              h.div(
                AlertDialogPopup(h, alertDialog, {
                  children: [
                    AlertDialogHeader(h).children(
                      AlertDialogTitle(h, alertDialog).children(`Delete ${deleting?.name ?? ""}?`),
                      AlertDialogDescription(h, alertDialog).children(
                        "A supplier with purchase orders cannot be deleted, so its order history stays intact.",
                      ),
                    ),
                    AlertDialogFooter(h).children(
                      alertDialog
                        .initialFocus(
                          Button(h, { element: alertDialog.close(h.button), variant: "ghost" }),
                        )
                        .children("Cancel"),
                      Button(h, { variant: "destructive" })
                        .on(
                          "click",
                          deleting === undefined
                            ? SuppliersPageMessage.RequestedCloseDeleteDialog()
                            : SuppliersPageMessage.ClickedConfirmDelete({
                                id: deleting.id,
                                name: deleting.name,
                              }),
                        )
                        .children("Delete"),
                    ),
                  ],
                }),
              ),
          }),
        );
      },
    }),
});

export const SuppliersPage = SuppliersPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(Suppliers.layer, SyncActivity.layer, DeleteSupplier.layer, SaveSupplier.layer),
  ),
);
