import { Command, Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { PlusSignCircleIcon } from "@hugeicons/core-free-icons";
import { CategoryId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { failureCopy } from "@/products/failureCopy";
import { Categories } from "@/queries/Categories";
import {
  Combobox,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSeparator,
} from "@/ui/Combobox";
import { Toast, ToastProvider } from "@/ui/Toast";

const CREATE_PREFIX = "create:";

const CategoryFieldMessage = UiSchema.TaggedEnum({
  RequestedOpenCategories: {},
  RequestedCloseCategories: {},
  RequestedCategoryText: { text: Schema.String },
  PickedCategoryOption: { value: Schema.NullOr(Schema.String) },
  SucceededCreateProductCategory: { id: CategoryId, name: Schema.String },
  FailedCreateProductCategory: { message: Schema.String },
});

const CategoryFieldEvents = UiSchema.TaggedEnum({
  Changed: { categoryId: CategoryId },
});

export class CreateProductCategory extends Command.Service<CreateProductCategory>()(
  "products/CreateProductCategory",
  {
    args: { name: Schema.String },
    success: CategoryFieldMessage,
    invalidates: () => replicaTags(entityKey("category")),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        ({ name }) =>
          command((store) => store("CreateCategory", { name })).pipe(
            Effect.map(({ result }) =>
              CategoryFieldMessage.SucceededCreateProductCategory({
                id: result.id,
                name: result.name,
              }),
            ),
            Effect.catch((failure) =>
              Effect.succeed(
                CategoryFieldMessage.FailedCreateProductCategory({
                  message: failureCopy(failure),
                }),
              ),
            ),
          ),
    ),
  );
}

const noop = () => undefined;

const decodeCategoryId = Schema.decodeUnknownSync(CategoryId);

export const CategoryFieldNoDeps = Html.component({
  name: "CategoryField",
  props: Schema.Struct({
    id: Schema.String,
    value: Schema.String,
    invalid: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    text: Schema.NullOr(Schema.String),
    creating: Schema.Boolean,
  }),
  message: CategoryFieldMessage,
  events: CategoryFieldEvents,
  queries: { categories: { query: Categories, args: () => ({}) } },
}).make({
  init: () => ({ open: false, text: null, creating: false }),
  update: ($, message) =>
    CategoryFieldMessage.match(message, {
      RequestedOpenCategories: () => $.evolve({ open: true }),
      RequestedCloseCategories: () => $.evolve({ open: false, text: null }),
      RequestedCategoryText: ({ text }) => $.evolve({ text }),
      PickedCategoryOption: ({ value }) => {
        const settled = $.evolve({ open: false, text: null });
        if (value === null) return settled;
        if (value.startsWith(CREATE_PREFIX)) {
          return $.model.creating
            ? settled
            : $.evolve({ open: false, text: null, creating: true }).run(
                CreateProductCategory.make({ name: value.slice(CREATE_PREFIX.length) }),
              );
        }
        return settled.emit(CategoryFieldEvents.Changed({ categoryId: decodeCategoryId(value) }));
      },
      SucceededCreateProductCategory: ({ id, name }) =>
        $.evolve({ creating: false })
          .send(
            ToastProvider,
            Toast.success({ id: `category-added-${id}`, title: `${name} added` }),
          )
          .emit(CategoryFieldEvents.Changed({ categoryId: id })),
      FailedCreateProductCategory: ({ message }) =>
        $.evolve({ creating: false }).send(
          ToastProvider,
          Toast.error({ id: "category-create-failed", title: message }),
        ),
    }),
  view: (h, model) => {
    const { id, invalid, value } = h.props;
    const categories = AsyncResult.isSuccess(h.queries.categories)
      ? [...h.queries.categories.value].sort((a, b) => a.name.localeCompare(b.name))
      : [];
    const selected = categories.find((category) => category.id === value) ?? null;
    const term = (model.text ?? "").trim();
    const lowered = term.toLowerCase();
    const matches = term
      ? categories.filter((category) => category.name.toLowerCase().includes(lowered))
      : categories;
    const canCreate = term !== "" && !categories.some(({ name }) => name.toLowerCase() === lowered);
    const items = [
      ...matches.map((category) => ({ value: category.id, label: category.name })),
      ...(canCreate ? [{ value: `${CREATE_PREFIX}${term}`, label: `Create “${term}”` }] : []),
    ];
    return Combobox(h, {
      key: "combobox",
      props: {
        id,
        open: model.open,
        value: selected?.id ?? null,
        inputValue: model.text ?? selected?.name ?? "",
        items,
        filteredItems: items,
        autoHighlight: true,
        disabled: model.creating,
      },
      onEmit: {
        RequestedOpen: () => CategoryFieldMessage.RequestedOpenCategories(),
        RequestedClose: () => CategoryFieldMessage.RequestedCloseCategories(),
        Picked: ({ value: picked }) =>
          CategoryFieldMessage.PickedCategoryOption({
            value: Predicate.isString(picked) ? picked : null,
          }),
        RequestedInputValue: ({ inputValue }) =>
          CategoryFieldMessage.RequestedCategoryText({ text: inputValue }),
        Highlighted: noop,
        Settled: noop,
      },
      view: (combobox) =>
        h.div.class("w-full").children(
          ComboboxInput(h, combobox, {
            element: h.input.attrs({ "aria-invalid": invalid === true ? "true" : undefined }),
            placeholder: "Search or add a category…",
          }),
          ComboboxPopup(h, combobox, {
            children: [
              ComboboxList(h, combobox).children(
                combobox.items.map((item) =>
                  item.value.startsWith(CREATE_PREFIX)
                    ? h.div(
                        matches.length > 0 && ComboboxSeparator(h, combobox),
                        ComboboxItem(h, combobox, {
                          value: item.value,
                          children: [
                            h.span
                              .class("flex min-w-0 items-center gap-2")
                              .children(
                                Icon(h, PlusSignCircleIcon, { class: "size-4 shrink-0" }).attr(
                                  "aria-hidden",
                                  "true",
                                ),
                                h.span.class("truncate").children(item.label),
                              ),
                          ],
                        }),
                      )
                    : ComboboxItem(h, combobox, { value: item.value, children: [item.label] }),
                ),
              ),
            ],
          }),
        ),
    });
  },
});

export const CategoryField = CategoryFieldNoDeps.pipe(
  Component.provide([Categories.layer, CreateProductCategory.layer]),
);
