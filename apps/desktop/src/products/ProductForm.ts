import {
  Category,
  CatalogName,
  INT4_MAX,
  MAX_CATALOG_NAME_LENGTH,
  Money,
  moneyFromRupees,
  moneyToRupees,
  ProductId,
  ProductSuggestions,
} from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { Command, Component, UiSchema, Validation } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { NumberControl } from "@/components/ControlGroup";
import { FormField } from "@/components/FormField";
import { PageAction, PageHeader, PageHeading, PageLayout } from "@/components/PageLayout";
import { replicaTags } from "@/domain/ReplicaTags";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { formatNumber } from "@/lib/format";
import { CategoryField } from "@/products/CategoryField";
import { failureCopy } from "@/products/failureCopy";
import { SuggestField } from "@/products/SuggestField";
import { Button } from "@/ui/Button";
import { Kbd } from "@/ui/Kbd";
import { NumberField } from "@/ui/NumberField";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import { Separator } from "@/ui/Separator";
import { Toast, ToastProvider } from "@/ui/Toast";

const STRENGTH_UNITS = ["mg", "mcg", "g", "ml", "l"] as const;
const StrengthUnit = Schema.Literals(STRENGTH_UNITS);
type StrengthUnit = typeof StrengthUnit.Type;

const DEFAULT_UNIT: StrengthUnit = "mg";
const MAX_PRICE = INT4_MAX / 100;
const FORM_ID = "product-form";

const Price = Schema.FiniteFromString.check(Schema.isBetween({ minimum: 0, maximum: MAX_PRICE }));
const UnitsPerPack = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: INT4_MAX }),
);

const priceRule = Validation.Rule.fromSchema(Price, (value) =>
  Number(value) > MAX_PRICE
    ? `Enter a price of ${formatNumber(MAX_PRICE)} or less.`
    : "Enter a valid price or leave this blank.",
);

const atMost = (length: number, label: string) =>
  Validation.Rule.maxLength(length, `${label} can be at most ${length} characters.`);

const ProductValidation = Validation.make({
  name: {
    required: "Product name is required.",
    rules: [
      [Str.hasNonWhitespace, "Product name is required."],
      Validation.Rule.fromSchema(
        CatalogName,
        `Product name can be at most ${MAX_CATALOG_NAME_LENGTH} characters.`,
      ),
    ],
  },
  categoryId: { required: "Category is required." },
  aisle: { rules: [atMost(64, "Aisle")] },
  composition: { rules: [atMost(160, "Composition")] },
  strength: { rules: [atMost(20, "Strength")] },
  strengthUnit: { value: StrengthUnit },
  unitsPerPack: {
    rules: [
      Validation.Rule.fromSchema(
        UnitsPerPack,
        "Units per pack must be a whole number of 1 or more.",
      ),
    ],
  },
  purchasePrice: { rules: [priceRule] },
  retailPrice: { rules: [priceRule] },
  unitPrice: { rules: [priceRule] },
});

const TextFieldName = Schema.Literals(["name", "aisle", "composition", "strength"]);
const NumberFieldName = Schema.Literals([
  "unitsPerPack",
  "purchasePrice",
  "retailPrice",
  "unitPrice",
]);

const ProductFormMessage = UiSchema.TaggedEnum({
  UpdatedTextField: { name: TextFieldName, value: Schema.String },
  UpdatedNumberField: { name: NumberFieldName, value: Schema.NullOr(Schema.Number) },
  PickedCategory: { categoryId: Schema.String },
  RequestedOpenStrengthUnit: {},
  RequestedCloseStrengthUnit: {},
  PickedStrengthUnit: { unit: Schema.String },
  SubmittedForm: {},
  RequestedCancel: {},
  PressedEscape: {},
  SucceededSaveProduct: { id: ProductId },
  FailedSaveProduct: { message: Schema.String },
});

export const ProductFormEvents = UiSchema.TaggedEnum({
  Saved: { id: ProductId },
  Cancelled: {},
});

export const ProductFields = {
  name: Schema.String,
  categoryId: Schema.String,
  aisle: Schema.NullOr(Schema.String),
  composition: Schema.NullOr(Schema.String),
  strength: Schema.NullOr(Schema.String),
  unitsPerPack: Schema.Number,
  purchasePrice: Schema.NullOr(Money),
  retailPrice: Schema.NullOr(Money),
  unitPrice: Schema.NullOr(Money),
};

export class CreateProduct extends Command.Service<CreateProduct>()("products/CreateProduct", {
  args: ProductFields,
  success: ProductFormMessage,
  invalidates: () => replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("CreateProduct", input)).pipe(
            Effect.map(({ result }) => ProductFormMessage.SucceededSaveProduct({ id: result.id })),
            Effect.catch((failure) =>
              Effect.succeed(
                ProductFormMessage.FailedSaveProduct({ message: failureCopy(failure) }),
              ),
            ),
          ),
    ),
  );
}

export class UpdateProduct extends Command.Service<UpdateProduct>()("products/UpdateProduct", {
  args: { id: ProductId, ...ProductFields },
  success: ProductFormMessage,
  invalidates: () => replicaTags(entityKey("product")),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("UpdateProduct", input)).pipe(
            Effect.map(({ result }) => ProductFormMessage.SucceededSaveProduct({ id: result.id })),
            Effect.catch((failure) =>
              Effect.succeed(
                ProductFormMessage.FailedSaveProduct({ message: failureCopy(failure) }),
              ),
            ),
          ),
    ),
  );
}

const EditableProduct = Schema.Struct({
  id: ProductId,
  name: Schema.String,
  categoryId: Schema.String,
  aisle: Schema.NullOr(Schema.String),
  composition: Schema.NullOr(Schema.String),
  strength: Schema.NullOr(Schema.String),
  unitsPerPack: Schema.Number,
  purchasePrice: Schema.NullOr(Money),
  retailPrice: Schema.NullOr(Money),
  unitPrice: Schema.NullOr(Money),
});
type EditableProduct = typeof EditableProduct.Type;

const STRENGTH_WITH_UNIT = /^([\d.]+)\s*(mg|mcg|g|ml|l)$/i;

const parseStrength = (value: string | null) => {
  const match = value?.match(STRENGTH_WITH_UNIT);
  if (!match) return { strength: value ?? "", strengthUnit: DEFAULT_UNIT };
  const unit = Schema.decodeUnknownOption(StrengthUnit)(match[2]?.toLowerCase());
  return { strength: match[1] ?? "", strengthUnit: Option.getOrElse(unit, () => DEFAULT_UNIT) };
};

const inputFromMoney = (value: Money | null) =>
  value === null ? "" : String(moneyToRupees(value));

const moneyFromInput = (value: string) =>
  value === "" ? null : Result.getOrNull(moneyFromRupees(Number(value)));

const computeUnitPrice = (unitsPerPack: string, retailPrice: string) => {
  const units = Number(unitsPerPack);
  const retail = Number(retailPrice);
  return retailPrice === "" || !Number.isFinite(units) || units < 1 || !Number.isFinite(retail)
    ? null
    : String(Math.round(retail / units));
};

const nullableText = (value: string) => value.trim() || null;

const initialValues = (product: EditableProduct | null, categories: ReadonlyArray<Category>) => {
  if (product === null) {
    return {
      name: "",
      categoryId: categories[0]?.id ?? "",
      aisle: "",
      composition: "",
      strength: "",
      strengthUnit: DEFAULT_UNIT,
      unitsPerPack: "",
      purchasePrice: "",
      retailPrice: "",
      unitPrice: "",
    };
  }
  return {
    name: product.name,
    categoryId: product.categoryId,
    aisle: product.aisle ?? "",
    composition: product.composition ?? "",
    ...parseStrength(product.strength),
    unitsPerPack: String(product.unitsPerPack),
    purchasePrice: inputFromMoney(product.purchasePrice),
    retailPrice: inputFromMoney(product.retailPrice),
    unitPrice: inputFromMoney(product.unitPrice),
  };
};

const numberOf = (value: string) => (value === "" ? null : Number(value));

const noop = () => undefined;

export const ProductFormNoDeps = Html.component({
  name: "ProductForm",
  props: Schema.Struct({
    product: Schema.NullOr(EditableProduct),
    categories: Schema.Array(Category),
    suggestions: ProductSuggestions,
  }),
  model: Schema.Struct({
    form: ProductValidation.State,
    strengthUnitOpen: Schema.Boolean,
    saving: Schema.Boolean,
  }),
  message: ProductFormMessage,
  events: ProductFormEvents,
}).make({
  init: ($) => ({
    form: ProductValidation.init(initialValues($.props.product, $.props.categories)),
    strengthUnitOpen: false,
    saving: false,
  }),
  update: ($, message) => {
    const tracksPacks = (categoryId: string) =>
      $.props.categories.find((category) => category.id === categoryId)?.tracksPacks ?? true;
    const edit = (apply: (form: typeof $.model.form) => typeof $.model.form) =>
      $.model.saving ? $.model : $.evolve({ form: apply });
    return ProductFormMessage.match(message, {
      UpdatedTextField: ({ name, value }) =>
        edit((form) => ProductValidation.change(form, name, value)),
      UpdatedNumberField: ({ name, value }) =>
        edit((form) => {
          const next = ProductValidation.change(form, name, value === null ? "" : String(value));
          const { retailPrice, unitsPerPack } = next.values;
          const unitPrice =
            name === "unitsPerPack" || name === "retailPrice"
              ? computeUnitPrice(unitsPerPack, retailPrice)
              : null;
          return unitPrice === null ? next : ProductValidation.change(next, "unitPrice", unitPrice);
        }),
      PickedCategory: ({ categoryId }) =>
        edit((form) => ProductValidation.change(form, "categoryId", categoryId)),
      RequestedOpenStrengthUnit: () => $.evolve({ strengthUnitOpen: true }),
      RequestedCloseStrengthUnit: () => $.evolve({ strengthUnitOpen: false }),
      PickedStrengthUnit: ({ unit }) =>
        Option.match(Schema.decodeUnknownOption(StrengthUnit)(unit), {
          onNone: () => $.evolve({ strengthUnitOpen: false }),
          onSome: (strengthUnit) =>
            $.evolve({
              strengthUnitOpen: false,
              form: (form) => ProductValidation.change(form, "strengthUnit", strengthUnit),
            }),
        }),
      SubmittedForm: () => {
        const form = ProductValidation.submit($.model.form);
        const values = ProductValidation.validate(form).value;
        if ($.model.saving || Option.isNone(values)) return $.evolve({ form });
        const value = values.value;
        const packs = tracksPacks(value.categoryId);
        const strength = value.strength.trim();
        const input = {
          name: value.name.trim(),
          categoryId: value.categoryId,
          aisle: nullableText(value.aisle),
          composition: nullableText(value.composition),
          strength: strength ? `${strength}${value.strengthUnit}` : null,
          unitsPerPack: packs ? Number(value.unitsPerPack || 1) : 1,
          purchasePrice: moneyFromInput(value.purchasePrice),
          retailPrice: packs ? moneyFromInput(value.retailPrice) : null,
          unitPrice: moneyFromInput(value.unitPrice),
        };
        const product = $.props.product;
        const saving = $.evolve({ form, saving: true });
        return product === null
          ? saving.run(CreateProduct.make(input))
          : saving.run(UpdateProduct.make({ id: product.id, ...input }));
      },
      RequestedCancel: () => $.emit(ProductFormEvents.Cancelled()),
      PressedEscape: () => $.emit(ProductFormEvents.Cancelled()),
      SucceededSaveProduct: ({ id }) =>
        $.evolve({ saving: false })
          .send(
            ToastProvider,
            Toast.success({
              id: "product-saved",
              title: $.props.product === null ? "Product created" : "Product updated",
            }),
          )
          .emit(ProductFormEvents.Saved({ id })),
      FailedSaveProduct: ({ message }) =>
        $.evolve({ saving: false }).send(
          ToastProvider,
          Toast.error({ id: "product-save-failed", title: message }),
        ),
    });
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "Enter", mod: true, whileTyping: true, message: ProductFormMessage.SubmittedForm() },
      { key: "Escape", whileTyping: true, message: ProductFormMessage.PressedEscape() },
    ]),
  ],
  view: (h, model) => {
    const { categories, product, suggestions } = h.props;
    const { fields } = ProductValidation.validate(model.form);
    const values = model.form.values;
    const packs =
      categories.find((category) => category.id === values.categoryId)?.tracksPacks ?? true;
    const errorOf = (field: Validation.Field<unknown>) =>
      field._tag === "Invalid" ? field.errors[0] : undefined;
    const col = (span: 3 | 2 | 6) =>
      span === 6 ? "sm:col-span-6" : span === 3 ? "sm:col-span-3" : "sm:col-span-2";

    const suggest = (
      name: "name" | "composition" | "aisle",
      options: {
        readonly label: string;
        readonly list: ReadonlyArray<string>;
        readonly empty: string;
        readonly placeholder: string;
        readonly autoFocus?: boolean;
        readonly span: 3 | 6;
      },
    ) =>
      h.div.class(col(options.span)).children(
        FormField(h, {
          id: `product-${name}`,
          label: options.label,
          error: errorOf(fields[name]),
          control: [
            SuggestField(h, {
              key: name,
              props: {
                id: `product-${name}`,
                value: values[name],
                suggestions: options.list,
                emptyMessage: options.empty,
                placeholder: options.placeholder,
                invalid: fields[name]._tag === "Invalid",
                autoFocus: options.autoFocus === true,
              },
              onEmit: {
                Changed: ({ value }) => ProductFormMessage.UpdatedTextField({ name, value }),
                Blurred: noop,
              },
            }),
          ],
        }),
      );

    const money = (
      name: "purchasePrice" | "retailPrice" | "unitPrice",
      options: {
        readonly label: string;
        readonly description?: string | undefined;
        readonly fractionDigits: number;
        readonly step: number;
        readonly span: 3 | 2;
      },
    ) =>
      h.div.class(col(options.span)).children(
        FormField(h, {
          id: `product-${name}`,
          label: options.label,
          description: options.description,
          error: errorOf(fields[name]),
          control: [
            NumberControl(h, {
              key: name,
              addon: "PKR",
              input: h.input
                .attrs({
                  id: `product-${name}`,
                  "aria-invalid": fields[name]._tag === "Invalid" ? "true" : undefined,
                })
                .class("text-start"),
              props: {
                value: numberOf(values[name]),
                min: 0,
                step: options.step,
                format: { maximumFractionDigits: options.fractionDigits },
              },
              onEmit: (event) =>
                event._tag === "Updated"
                  ? ProductFormMessage.UpdatedNumberField({ name, value: event.value })
                  : undefined,
            }),
          ],
        }),
      );

    const strengthUnit = Select(h, {
      key: "strength-unit",
      props: {
        open: model.strengthUnitOpen,
        value: values.strengthUnit,
        items: STRENGTH_UNITS.map((unit) => ({ value: unit, label: unit })),
      },
      onEmit: {
        RequestedOpen: () => ProductFormMessage.RequestedOpenStrengthUnit(),
        RequestedClose: () => ProductFormMessage.RequestedCloseStrengthUnit(),
        Picked: ({ value }) => ProductFormMessage.PickedStrengthUnit({ unit: String(value) }),
        Settled: noop,
      },
      view: (select) =>
        h.div(
          SelectTrigger(h, select, { size: "sm" }).attr("aria-label", "Strength unit"),
          SelectPopup(h, select, {
            children: STRENGTH_UNITS.map((unit) =>
              SelectItem(h, select, { children: [unit], value: unit }),
            ),
          }),
        ),
    });

    const title = product === null ? "Add product" : "Edit product";
    return PageLayout(h, { width: "narrow" }).children(
      PageHeader(h).children(
        PageHeading(h).children(title),
        PageAction(h).children(
          Button(h, { size: "sm", variant: "ghost" })
            .attr("type", "button")
            .on("click", ProductFormMessage.RequestedCancel())
            .children("Cancel", Kbd(h).children("Esc")),
          Button(h, { size: "sm", loading: model.saving })
            .attrs({ form: FORM_ID, type: "submit" })
            .disabled(model.saving)
            .children(
              product === null ? "Create product" : "Save changes",
              Kbd(h).children("Ctrl ↵"),
            ),
        ),
      ),
      h.form
        .attrs({ id: FORM_ID, novalidate: "" })
        .on("submit", ProductFormMessage.SubmittedForm())
        .class("grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-6")
        .children(
          suggest("name", {
            label: "Name",
            list: suggestions.names,
            empty: "No matching product.",
            placeholder: "e.g. Panadol",
            autoFocus: true,
            span: 6,
          }),
          h.div.class(col(3)).children(
            FormField(h, {
              id: "product-categoryId",
              label: "Category",
              error: errorOf(fields.categoryId),
              control: [
                CategoryField(h, {
                  key: "category",
                  props: {
                    id: "product-categoryId",
                    value: values.categoryId,
                    invalid: fields.categoryId._tag === "Invalid",
                  },
                  onEmit: {
                    Changed: ({ categoryId }) => ProductFormMessage.PickedCategory({ categoryId }),
                  },
                }),
              ],
            }),
          ),
          suggest("composition", {
            label: "Composition",
            list: suggestions.compositions,
            empty: "No matching composition.",
            placeholder: "e.g. Paracetamol",
            span: 3,
          }),
          h.div.class(col(3)).children(
            FormField(h, {
              id: "product-strength",
              label: "Strength",
              error: errorOf(fields.strength),
              control: [
                NumberControl(h, {
                  key: "strength",
                  addon: [strengthUnit],
                  input: h.input
                    .attrs({
                      id: "product-strength",
                      placeholder: "e.g. 500",
                      "aria-invalid": fields.strength._tag === "Invalid" ? "true" : undefined,
                    })
                    .class("text-start"),
                  props: {
                    value: numberOf(values.strength),
                    min: 0,
                    format: { maximumFractionDigits: 2 },
                  },
                  onEmit: (event) =>
                    event._tag === "Updated"
                      ? ProductFormMessage.UpdatedTextField({
                          name: "strength",
                          value: event.value === null ? "" : String(event.value),
                        })
                      : undefined,
                }),
              ],
            }),
          ),
          packs
            ? h.div.class("contents").children(
                h.div.class(col(3)).children(
                  FormField(h, {
                    id: "product-unitsPerPack",
                    label: "Units per pack",
                    error: errorOf(fields.unitsPerPack),
                    control: [
                      NumberField(h, {
                        key: "unitsPerPack",
                        input: h.input
                          .attrs({
                            id: "product-unitsPerPack",
                            placeholder: "1",
                            "aria-invalid":
                              fields.unitsPerPack._tag === "Invalid" ? "true" : undefined,
                          })
                          .class("text-start"),
                        props: {
                          value: numberOf(values.unitsPerPack),
                          min: 1,
                          step: 1,
                          format: { maximumFractionDigits: 0 },
                        },
                        onEmit: (event) =>
                          event._tag === "Updated"
                            ? ProductFormMessage.UpdatedNumberField({
                                name: "unitsPerPack",
                                value: event.value,
                              })
                            : undefined,
                        view: (parts) => [parts.group.children(parts.input)],
                      }),
                    ],
                  }),
                ),
                Separator(h, { class: "sm:col-span-6" }),
                money("purchasePrice", {
                  label: "Purchase price",
                  description: "Cost of one pack",
                  fractionDigits: 2,
                  step: 0.01,
                  span: 2,
                }),
                money("retailPrice", {
                  label: "Retail price",
                  description: "Price of one pack",
                  fractionDigits: 2,
                  step: 0.01,
                  span: 2,
                }),
                money("unitPrice", {
                  label: "Unit price",
                  description: "Retail ÷ units per pack",
                  fractionDigits: 0,
                  step: 1,
                  span: 2,
                }),
              )
            : h.div.class("contents").children(
                Separator(h, { class: "sm:col-span-6" }),
                money("purchasePrice", {
                  label: "Purchase price",
                  fractionDigits: 2,
                  step: 0.01,
                  span: 3,
                }),
                money("unitPrice", {
                  label: "Retail price",
                  fractionDigits: 0,
                  step: 1,
                  span: 3,
                }),
              ),
          suggest("aisle", {
            label: "Aisle",
            list: suggestions.aisles,
            empty: "No matching aisle.",
            placeholder: "e.g. A3",
            span: 3,
          }),
        ),
    );
  },
});

export const ProductForm = ProductFormNoDeps.pipe(
  Component.provide([CreateProduct.layer, UpdateProduct.layer]),
);
