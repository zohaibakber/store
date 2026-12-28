import {
  Add01Icon,
  Delete02Icon,
  PencilEdit02Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import { SupplierId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";

import { tableWindow } from "@/components/DataTable";
import { DetailLoadError } from "@/components/DetailLoadError";
import { Icon } from "@/components/Icon";
import { PageHeading, PageLayout, PageHeader } from "@/components/PageLayout";
import { invalidationTags } from "@/domain/ReplicaTags";
import { titleOf } from "@/domain/RouteMeta";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { EMPTY } from "@/lib/format";
import { PurchasingGateNotice, purchasingGateOf } from "@/purchases/PurchasingGate";
import { Suppliers } from "@/queries/Suppliers";
import { SyncActivity } from "@/queries/SyncActivity";
import { AppRoute } from "@/routes";
import { SessionProvider } from "@/session/SessionProvider";
import { SupplierSheet } from "@/suppliers/SupplierSheet";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import { CardSurface } from "@/ui/Card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";
import { Skeleton } from "@/ui/Skeleton";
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

export class DeleteSupplier extends Command.Service<DeleteSupplier>()("suppliers/DeleteSupplier", {
  args: { id: SupplierId, name: Schema.String },
  success: SuppliersPageMessage,
  optimistic: ({ id }) => [
    Suppliers.patch({}, (list) => list.filter((supplier) => supplier.id !== id)),
  ],
  invalidates: () => invalidationTags(entityKey("supplier")),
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
                  message: failureCopy(failure),
                }),
              onSuccess: () => SuppliersPageMessage.SucceededDeleteSupplier({ name }),
            }),
          ),
    ),
  );
}

const SheetState = Schema.Struct({ editing: Schema.NullOr(SupplierId) });

export const SuppliersPage = Html.component({
  name: "SuppliersPage",
  props: Schema.Struct({ route: AppRoute.subset(["Suppliers"]) }),
  model: Schema.Struct({
    sheet: Schema.NullOr(SheetState),
    deleting: Schema.NullOr(SupplierId),
  }),
  message: SuppliersPageMessage,
  reads: { session: SessionProvider },
  queries: {
    suppliers: { query: Suppliers, restore: false, args: () => ({}) },
    activity: { query: SyncActivity, restore: false, args: () => ({}) },
  },
}).make({
  init: () => ({ sheet: null, deleting: null }),
  update: {
    ClickedAddSupplier: ($) => $.evolve({ sheet: { editing: null } }),
    ClickedEditSupplier: ($, { id }) => $.evolve({ sheet: { editing: id } }),
    ClickedDeleteSupplier: ($, { id }) => $.evolve({ deleting: id }),
    RequestedCloseSheet: ($) => $.evolve({ sheet: null }),
    SavedSupplier: ($) => $.evolve({ sheet: null }),
    RequestedCloseDeleteDialog: ($) => $.evolve({ deleting: null }),
    ClickedConfirmDelete: ($, { id, name }) =>
      $.evolve({ deleting: null }).run(DeleteSupplier.make({ id, name })),
    SucceededDeleteSupplier: ($, { name }) =>
      $.send(ToastProvider, Toast.success({ id: "supplier-deleted", title: `${name} deleted` })),
    FailedDeleteSupplier: ($, { message }) =>
      $.send(ToastProvider, Toast.error({ id: "supplier-delete-failed", title: message })),
  },
  head: ($) => [Head.title(titleOf($.props.route))],
  view: (h, model) => {
    const gate = purchasingGateOf(h.reads.session.workspace, h.queries.activity);
    const addButton = () =>
      Button(h)
        .disabled(gate.blocked)
        .on("click", SuppliersPageMessage.ClickedAddSupplier())
        .children(Icon(h, Add01Icon), "Add supplier");
    return AsyncResult.match(h.queries.suppliers, {
      onInitial: () =>
        PageLayout(h, { width: "wide" }).children(
          PageHeader(h).children(
            PageHeading(h).class("me-auto").children("Suppliers"),
            addButton(),
          ),
          PurchasingGateNotice(h, gate),
          CardSurface(h)
            .attr("aria-busy", "true")
            .class("*:data-[slot=table-container]:overflow-x-visible")
            .children(
              Table(h)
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
                    Array.from({ length: 5 }, (_, index) =>
                      TableRow(h)
                        .key(`skeleton-${index}`)
                        .children(
                          TableCell(h).children(Skeleton(h).class("h-4 w-36")),
                          TableCell(h).children(Skeleton(h).class("h-4 w-28")),
                          TableCell(h).children(Skeleton(h).class("h-4 w-44")),
                          TableCell(h).children(Skeleton(h).class("ms-auto h-4 w-10")),
                        ),
                    ),
                  ),
                ),
            ),
        ),
      onFailure: ({ cause }) => DetailLoadError(h, { error: cause, subject: "suppliers" }),
      onSuccess: ({ value: suppliers }) => {
        const sheetKey: string = model.sheet?.editing ?? "new";
        const editingSupplier =
          model.sheet?.editing == null
            ? null
            : (suppliers.find((supplier) => supplier.id === model.sheet?.editing) ?? null);
        const deleting = suppliers.find((supplier) => supplier.id === model.deleting);
        return PageLayout(h, { width: "wide" }).children(
          PageHeader(h).children(
            PageHeading(h).class("me-auto").children("Suppliers"),
            addButton(),
          ),
          PurchasingGateNotice(h, gate),
          CardSurface(h)
            .class("*:data-[slot=table-container]:overflow-x-visible")
            .children(
              suppliers.length === 0
                ? Empty(h).children(
                    EmptyHeader(h).children(
                      EmptyMedia(h).children(Icon(h, UserMultipleIcon)),
                      EmptyTitle(h).children("No suppliers yet"),
                      EmptyDescription(h).children(
                        "Add the wholesalers and distributors you buy from, then send them purchase orders.",
                      ),
                    ),
                    EmptyContent(h).children(addButton()),
                  )
                : VirtualList(h, {
                    key: "suppliers",
                    props: tableWindow(suppliers.map((supplier) => supplier.id)),
                    view: (list) =>
                      list.table(Table(h).class("table-fixed")).children(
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
                        list.list(TableBody(h)).children(
                          list.items.map((index) => {
                            const supplier = suppliers[index]!;
                            return list
                              .item({ element: TableRow(h).key(supplier.id), index })
                              .children(
                                TableCell(h)
                                  .class("max-w-0")
                                  .children(
                                    h.span
                                      .attr("title", supplier.name)
                                      .class("block truncate font-medium")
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
                                  h.div.class("flex justify-end gap-1").children(
                                    Tooltip(h, {
                                      key: `edit-${supplier.id}`,
                                      props: {},
                                      view: (tooltip) =>
                                        h.span.class("contents").children(
                                          tooltip
                                            .trigger(
                                              Button(h, { size: "icon-sm", variant: "ghost" })
                                                .attr("aria-label", `Edit ${supplier.name}`)
                                                .disabled(gate.blocked)
                                                .on(
                                                  "click",
                                                  SuppliersPageMessage.ClickedEditSupplier({
                                                    id: supplier.id,
                                                  }),
                                                ),
                                            )
                                            .children(Icon(h, PencilEdit02Icon)),
                                          TooltipPopup(h, tooltip, { children: ["Edit"] }),
                                        ),
                                    }),
                                    Button(h, { size: "icon-sm", variant: "ghost" })
                                      .attr("aria-label", `Delete ${supplier.name}`)
                                      .disabled(gate.blocked)
                                      .on(
                                        "click",
                                        SuppliersPageMessage.ClickedDeleteSupplier({
                                          id: supplier.id,
                                        }),
                                      )
                                      .children(Icon(h, Delete02Icon)),
                                  ),
                                ),
                              );
                          }),
                        ),
                      ),
                  }),
            ),
          model.sheet !== null &&
            SupplierSheet(h, {
              key: sheetKey,
              props: {
                initialSupplier: editingSupplier,
                taken: suppliers.map((supplier) => supplier.name),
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
    });
  },
});
