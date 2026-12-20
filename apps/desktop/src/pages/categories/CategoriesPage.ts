import { Delete02Icon, InformationCircleIcon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { Category, CategoryId, MAX_CATALOG_NAME_LENGTH } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";

import { tableWindow } from "@/components/DataTable";
import { Icon } from "@/components/Icon";
import { PageHeading, PageLayout, PageToolbar } from "@/components/PageLayout";
import { SegmentedRadio } from "@/components/SegmentedRadio";
import { invalidationTags } from "@/domain/ReplicaTags";
import { titleOf } from "@/domain/RouteMeta";
import { failureCopy, type InventoryFailure } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { EMPTY, formatCount, formatNumber } from "@/lib/format";
import { Categories } from "@/queries/Categories";
import { CategoryProductCounts } from "@/queries/CategoryProductCounts";
import { AppRoute } from "@/routes";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/ui/AlertDialog";
import { Button } from "@/ui/Button";
import { Frame } from "@/ui/Frame";
import { Input } from "@/ui/Input";
import { Skeleton } from "@/ui/Skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/Table";
import { Toast, ToastProvider } from "@/ui/Toast";
import { Tooltip, TooltipPopup } from "@/ui/Tooltip";

const SOLD_AS_OPTIONS = [
  { value: "packs", label: "Packs" },
  { value: "units", label: "Units" },
] as const;

const PACKS_HINT =
  "Units is for items sold one at a time: products skip pack size and pack price, and stock arrives as a quantity with an expiry. Purchase price stays the pack cost.";

const normalized = (name: string) => name.trim().toLocaleLowerCase();

const CategoriesPageMessage = UiSchema.TaggedEnum({
  UpdatedNewName: { name: Schema.String },
  PickedNewSoldAs: { tracksPacks: Schema.Boolean },
  SubmittedNewCategory: {},
  PressedNewNameKey: { key: Schema.String },
  ClickedRename: { id: CategoryId },
  UpdatedRenameDraft: { draft: Schema.String },
  BlurredRenameInput: {},
  PressedRenameKey: { key: Schema.String },
  PickedSoldAs: { id: CategoryId, tracksPacks: Schema.Boolean },
  ClickedDelete: { id: CategoryId },
  RequestedCloseDeleteDialog: {},
  ConfirmedDelete: {},
  SucceededCreateCategory: { name: Schema.String },
  SucceededRenameCategory: {},
  SucceededDeleteCategory: { name: Schema.String },
  SucceededChangeSoldAs: {},
  FailedCategoryCommand: { message: Schema.String },
});

const failed = (failure: InventoryFailure) =>
  CategoriesPageMessage.FailedCategoryCommand({ message: failureCopy(failure) });

export class CreateCategory extends Command.Service<CreateCategory>()("products/CreateCategory", {
  args: { name: Schema.String, tracksPacks: Schema.Boolean },
  success: CategoriesPageMessage,
  invalidates: () => invalidationTags(entityKey("category")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("CreateCategory", input)).pipe(
            Effect.match({
              onFailure: failed,
              onSuccess: ({ result }) =>
                CategoriesPageMessage.SucceededCreateCategory({ name: result.name }),
            }),
          ),
    ),
  );
}

export class UpdateCategory extends Command.Service<UpdateCategory>()("products/UpdateCategory", {
  args: {
    id: CategoryId,
    name: Schema.String,
    tracksPacks: Schema.Boolean,
    renamed: Schema.Boolean,
  },
  success: CategoriesPageMessage,
  optimistic: ({ id, name, tracksPacks }) => [
    Categories.patch({}, (list) =>
      list.map((category) => (category.id === id ? { ...category, name, tracksPacks } : category)),
    ),
  ],
  invalidates: () => invalidationTags(entityKey("category"), entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ renamed, ...input }) =>
          command((store) => store("UpdateCategory", input)).pipe(
            Effect.match({
              onFailure: failed,
              onSuccess: () =>
                renamed
                  ? CategoriesPageMessage.SucceededRenameCategory()
                  : CategoriesPageMessage.SucceededChangeSoldAs(),
            }),
          ),
    ),
  );
}

export class DeleteCategory extends Command.Service<DeleteCategory>()("products/DeleteCategory", {
  args: { id: CategoryId, name: Schema.String },
  success: CategoriesPageMessage,
  optimistic: ({ id }) => [
    Categories.patch({}, (list) => list.filter((category) => category.id !== id)),
  ],
  invalidates: () => invalidationTags(entityKey("category")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ id, name }) =>
          command((store) => store("DeleteCategory", { id })).pipe(
            Effect.match({
              onFailure: failed,
              onSuccess: () => CategoriesPageMessage.SucceededDeleteCategory({ name }),
            }),
          ),
    ),
  );
}

const CategoriesPageProps = Schema.Struct({ route: AppRoute.subset(["Categories"]) });

export const CategoriesPage = Html.component({
  name: "CategoriesPage",
  props: CategoriesPageProps,
  model: Schema.Struct({
    newName: Schema.String,
    newTracksPacks: Schema.Boolean,
    editing: Schema.NullOr(CategoryId),
    draft: Schema.String,
    deleting: Schema.NullOr(CategoryId),
    pending: Schema.Boolean,
  }),
  message: CategoriesPageMessage,
  queries: {
    categories: { query: Categories, restore: false, args: () => ({}) },
    counts: { query: CategoryProductCounts, restore: false, args: () => ({}) },
  },
}).make({
  init: () => ({
    newName: "",
    newTracksPacks: true,
    editing: null,
    draft: "",
    deleting: null,
    pending: false,
  }),
  update: ($, message) => {
    const categories = AsyncResult.isSuccess($.queries.categories)
      ? $.queries.categories.value
      : [];
    const taken = new Set(categories.map(({ name }) => normalized(name)));
    const named = (id: CategoryId | null) => categories.find((category) => category.id === id);
    const trimmed = $.model.newName.trim();
    const canCreate =
      trimmed.length > 0 &&
      trimmed.length <= MAX_CATALOG_NAME_LENGTH &&
      !taken.has(normalized(trimmed)) &&
      !$.model.pending;
    const create = () =>
      canCreate
        ? $.evolve({ pending: true }).run(
            CreateCategory.make({ name: trimmed, tracksPacks: $.model.newTracksPacks }),
          )
        : $.model;
    const commitRename = () => {
      const category = named($.model.editing);
      const name = $.model.draft.trim();
      if (category === undefined) return $.evolve({ editing: null });
      const stop = $.evolve({ editing: null });
      if (name === "" || name === category.name) return stop;
      if (taken.has(normalized(name)) && normalized(name) !== normalized(category.name)) {
        return stop.send(
          ToastProvider,
          Toast.error({ id: "category-exists", title: `${name} already exists` }),
        );
      }
      return stop.run(
        UpdateCategory.make({
          id: category.id,
          name,
          tracksPacks: category.tracksPacks,
          renamed: true,
        }),
      );
    };
    return CategoriesPageMessage.match(message, {
      UpdatedNewName: ({ name }) => $.evolve({ newName: name }),
      PickedNewSoldAs: ({ tracksPacks }) => $.evolve({ newTracksPacks: tracksPacks }),
      SubmittedNewCategory: create,
      PressedNewNameKey: ({ key }) =>
        key === "Enter"
          ? create()
          : key === "Escape" && $.model.newName !== ""
            ? $.evolve({ newName: "" })
            : $.model,
      ClickedRename: ({ id }) => $.evolve({ editing: id, draft: named(id)?.name ?? "" }),
      UpdatedRenameDraft: ({ draft }) => $.evolve({ draft }),
      BlurredRenameInput: commitRename,
      PressedRenameKey: ({ key }) =>
        key === "Enter" ? commitRename() : key === "Escape" ? $.evolve({ editing: null }) : $.model,
      PickedSoldAs: ({ id, tracksPacks }) => {
        const category = named(id);
        return category === undefined || category.tracksPacks === tracksPacks
          ? $.model
          : $.run(UpdateCategory.make({ id, name: category.name, tracksPacks, renamed: false }));
      },
      ClickedDelete: ({ id }) => $.evolve({ deleting: id }),
      RequestedCloseDeleteDialog: () => $.evolve({ deleting: null }),
      ConfirmedDelete: () => {
        const category = named($.model.deleting);
        return category === undefined
          ? $.evolve({ deleting: null })
          : $.evolve({ deleting: null }).run(
              DeleteCategory.make({ id: category.id, name: category.name }),
            );
      },
      SucceededCreateCategory: ({ name }) =>
        $.evolve({ newName: "", pending: false }).send(
          ToastProvider,
          Toast.success({ id: `category-added-${name}`, title: `${name} added` }),
        ),
      SucceededRenameCategory: () =>
        $.send(ToastProvider, Toast.success({ id: "category-renamed", title: "Category renamed" })),
      SucceededDeleteCategory: ({ name }) =>
        $.send(
          ToastProvider,
          Toast.success({ id: `category-deleted-${name}`, title: `${name} deleted` }),
        ),
      SucceededChangeSoldAs: () => $.model,
      FailedCategoryCommand: ({ message }) =>
        $.evolve({ pending: false }).send(
          ToastProvider,
          Toast.error({ id: "category-failed", title: message }),
        ),
    });
  },
  head: () => [Head.title(titleOf(AppRoute.Categories()))],
  view: (h, model) => {
    const categoriesReady = AsyncResult.isSuccess(h.queries.categories);
    const categories = categoriesReady ? h.queries.categories.value : [];
    const countsByCategory = AsyncResult.isSuccess(h.queries.counts)
      ? new Map(h.queries.counts.value.map(({ categoryId, count }) => [categoryId, count]))
      : null;
    const taken = new Set(categories.map(({ name }) => normalized(name)));
    const duplicate = taken.has(normalized(model.newName));
    const canSave =
      Str.hasNonWhitespace(model.newName) &&
      model.newName.trim().length <= MAX_CATALOG_NAME_LENGTH &&
      !duplicate &&
      !model.pending;
    const deleting = categories.find((category) => category.id === model.deleting);

    const soldAs = (
      label: string,
      tracksPacks: boolean,
      pick: (tracksPacks: boolean) => (typeof CategoriesPageMessage)["Type"],
      key: string,
    ) =>
      SegmentedRadio(h, {
        key,
        label,
        onPick: (value) => pick(value === "packs"),
        options: SOLD_AS_OPTIONS.map((option) => ({ ...option, label: [option.label] })),
        value: tracksPacks ? "packs" : "units",
      });

    const count = (category: Category) =>
      countsByCategory === null
        ? h.span.class("text-muted-foreground").children(EMPTY)
        : h.span.children(formatNumber(countsByCategory.get(category.id) ?? 0));

    const nameCell = (category: Category) =>
      model.editing === category.id
        ? Input(h, {
            props: { value: model.draft },
            size: "sm",
            onUpdate: ({ value }) => CategoriesPageMessage.UpdatedRenameDraft({ draft: value }),
            element: h.input
              .attrs({
                "aria-label": `Rename ${category.name}`,
                maxlength: String(MAX_CATALOG_NAME_LENGTH),
                type: "text",
              })
              .on("blur", CategoriesPageMessage.BlurredRenameInput())
              .on("keydown", ({ key }) => CategoriesPageMessage.PressedRenameKey({ key })),
          })
        : h.button
            .attrs({ title: "Click to rename", type: "button" })
            .class(
              "max-w-full cursor-text truncate rounded-sm text-start leading-tight font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
            )
            .on("click", CategoriesPageMessage.ClickedRename({ id: category.id }))
            .children(category.name);

    const cells = (category: Category) =>
      [
        TableCell(h).children(nameCell(category)),
        TableCell(h).children(
          soldAs(
            `How ${category.name} is sold`,
            category.tracksPacks,
            (tracksPacks) => CategoriesPageMessage.PickedSoldAs({ id: category.id, tracksPacks }),
            `sold-as-${category.id}`,
          ),
        ),
        TableCell(h).children(h.div.class("text-end tabular-nums").children(count(category))),
        TableCell(h).children(
          h.div.class("-my-1 flex justify-end gap-1").children(
            Button(h, { size: "icon-xs", variant: "ghost" })
              .attrs({ "aria-label": `Rename ${category.name}`, title: "Rename" })
              .on("click", CategoriesPageMessage.ClickedRename({ id: category.id }))
              .children(Icon(h, PencilEdit02Icon)),
            Button(h, { size: "icon-xs", variant: "ghost" })
              .attr("aria-label", `Delete ${category.name}`)
              .on("click", CategoriesPageMessage.ClickedDelete({ id: category.id }))
              .children(Icon(h, Delete02Icon)),
          ),
        ),
      ] as const;

    const newCells = [
      TableCell(h).children(
        Input(h, {
          props: { value: model.newName, disabled: model.pending },
          size: "sm",
          class: "max-w-sm",
          onUpdate: ({ value }) => CategoriesPageMessage.UpdatedNewName({ name: value }),
          element: h.input
            .attrs({
              "aria-invalid": duplicate ? "true" : undefined,
              "aria-label": "New category name",
              maxlength: String(MAX_CATALOG_NAME_LENGTH),
              placeholder: duplicate ? "Already exists" : "New category name",
              type: "text",
            })
            .on("keydown", ({ key }) => CategoriesPageMessage.PressedNewNameKey({ key })),
        }),
      ),
      TableCell(h).children(
        soldAs(
          "How the new category is sold",
          model.newTracksPacks,
          (tracksPacks) => CategoriesPageMessage.PickedNewSoldAs({ tracksPacks }),
          "sold-as-new",
        ),
      ),
      TableCell(h),
      TableCell(h).children(
        h.div
          .class("flex justify-end")
          .children(
            Button(h, { size: "sm" })
              .disabled(!canSave)
              .on("click", CategoriesPageMessage.SubmittedNewCategory())
              .children("Add"),
          ),
      ),
    ] as const;

    return PageLayout(h).children(
      PageToolbar(h).children(
        PageHeading(h).class("me-auto").children("Categories"),
        h.span
          .class("text-sm text-muted-foreground tabular-nums")
          .children(
            categoriesReady ? formatCount(categories.length, "category", "categories") : EMPTY,
          ),
      ),
      Frame(h)
        .class("w-full")
        .children(
          VirtualList(h, {
            key: "categories",
            props: {
              ...tableWindow(["new", ...categories.map((category) => category.id)], 43),
              sticky: [0],
            },
            view: (list) =>
              list.table(Table(h, { variant: "card" })).children(
                TableHeader(h).children(
                  TableRow(h).children(
                    TableHead(h).class("w-full").children("Name"),
                    TableHead(h).children(
                      h.span.class("inline-flex items-center gap-1").children(
                        "Sold as",
                        Tooltip(h, {
                          key: "packs-hint",
                          props: {},
                          view: (tooltip) =>
                            h.span.class("contents").children(
                              tooltip
                                .trigger(
                                  Button(h, { size: "icon-xs", variant: "ghost" }).attr(
                                    "aria-label",
                                    "About selling in packs",
                                  ),
                                )
                                .children(Icon(h, InformationCircleIcon, { class: "size-3.5" })),
                              TooltipPopup(h, tooltip, {
                                children: [h.div.class("max-w-72").children(PACKS_HINT)],
                              }),
                            ),
                        }),
                      ),
                    ),
                    TableHead(h)
                      .class("ps-8")
                      .children(h.div.class("text-end").children("Products")),
                    TableHead(h).children(h.span.class("sr-only").children("Actions")),
                  ),
                ),
                categoriesReady
                  ? list.list(TableBody(h)).children(
                      list.items.map((index) => {
                        if (index === 0)
                          return list
                            .item({ element: TableRow(h).key("new"), index })
                            .children(newCells);
                        const category = categories[index - 1]!;
                        return list
                          .item({ element: TableRow(h).key(category.id), index })
                          .children(cells(category));
                      }),
                    )
                  : TableBody(h).children(
                      TableRow(h).children(newCells),
                      Array.from({ length: 6 }, (_, index) =>
                        TableRow(h)
                          .key(`skeleton-${index}`)
                          .attr("aria-hidden", "true")
                          .children(
                            TableCell(h).children(Skeleton(h).class("h-4 w-40")),
                            TableCell(h).children(Skeleton(h).class("h-6 w-24")),
                            TableCell(h).children(
                              h.div
                                .class("flex justify-end")
                                .children(Skeleton(h).class("h-4 w-8")),
                            ),
                            TableCell(h).children(
                              h.div
                                .class("flex justify-end")
                                .children(Skeleton(h).class("h-6 w-12")),
                            ),
                          ),
                      ),
                    ),
              ),
          }),
        ),
      AlertDialog(h, {
        key: "delete-category",
        props: { open: deleting !== undefined },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => CategoriesPageMessage.RequestedCloseDeleteDialog(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div(
            AlertDialogPopup(h, dialog, {
              children: [
                AlertDialogHeader(h).children(
                  AlertDialogTitle(h, dialog).children(`Delete ${deleting?.name ?? ""}?`),
                  AlertDialogDescription(h, dialog).children(
                    "Products still in this category keep it, so move them first.",
                  ),
                ),
                AlertDialogFooter(h).children(
                  Button(h, { element: dialog.close(h.button), variant: "ghost" }).children(
                    "Cancel",
                  ),
                  Button(h, { variant: "destructive" })
                    .on("click", CategoriesPageMessage.ConfirmedDelete())
                    .children("Delete"),
                ),
              ],
            }),
          ),
      }),
    );
  },
});
