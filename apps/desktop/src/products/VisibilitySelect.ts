import { Product, ProductId } from "@store/contracts";
import { entityKey } from "@store/contracts/replica";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { invalidationTags } from "@/domain/ReplicaTags";
import { failureCopy } from "@/inventory/errors";
import { InventoryWorkspace } from "@/inventory/InventoryWorkspace";
import { ProductFields } from "@/products/ProductForm";
import { ProductDetail } from "@/queries/ProductDetail";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "@/ui/Select";
import { Toast, ToastProvider } from "@/ui/Toast";

const VISIBILITY_OPTIONS = [
  { value: "visible", label: "Visible to customers" },
  { value: "hidden", label: "Hidden from customers" },
] as const;

const VisibilitySelectMessage = UiSchema.TaggedEnum({
  RequestedOpenVisibility: {},
  RequestedCloseVisibility: {},
  PickedVisibility: { value: Schema.String },
  SucceededSetVisibility: { visible: Schema.Boolean },
  FailedSetVisibility: { message: Schema.String },
});

export class SetProductVisibility extends Command.Service<SetProductVisibility>()(
  "products/SetProductVisibility",
  {
    args: { id: ProductId, ...ProductFields, visible: Schema.Boolean },
    success: VisibilitySelectMessage,
    optimistic: ({ id, visible }) => [
      ProductDetail.patch({ id }, (product) => (product === null ? null : { ...product, visible })),
    ],
    invalidates: ({ id }) => [
      ...invalidationTags(entityKey("product")),
      ProductDetail.entry({ id }),
    ],
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      InventoryWorkspace,
      ({ command }) =>
        (input) =>
          command((store) => store("UpdateProduct", input)).pipe(
            Effect.match({
              onFailure: (failure) =>
                VisibilitySelectMessage.FailedSetVisibility({ message: failureCopy(failure) }),
              onSuccess: () =>
                VisibilitySelectMessage.SucceededSetVisibility({ visible: input.visible }),
            }),
          ),
    ),
  );
}

const noop = () => undefined;

export const VisibilitySelectNoDeps = Html.component({
  name: "VisibilitySelect",
  props: Schema.Struct({ product: Product }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: VisibilitySelectMessage,
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    VisibilitySelectMessage.match(message, {
      RequestedOpenVisibility: () => $.evolve({ open: true }),
      RequestedCloseVisibility: () => $.evolve({ open: false }),
      PickedVisibility: ({ value }) => {
        const closed = $.evolve({ open: false });
        const { product } = $.props;
        const visible = value === "visible";
        if (visible === product.visible) return closed;
        return closed.run(
          SetProductVisibility.make({
            id: product.id,
            name: product.name,
            categoryId: product.categoryId,
            aisle: product.aisle,
            composition: product.composition,
            strength: product.strength,
            unitsPerPack: product.unitsPerPack,
            purchasePrice: product.purchasePrice,
            retailPrice: product.retailPrice,
            unitPrice: product.unitPrice,
            visible,
          }),
        );
      },
      SucceededSetVisibility: ({ visible }) =>
        $.send(
          ToastProvider,
          Toast.success({
            id: "visibility-changed",
            title: visible ? "Product is visible to customers" : "Product hidden from customers",
          }),
        ),
      FailedSetVisibility: ({ message }) =>
        $.send(ToastProvider, Toast.error({ id: "visibility-failed", title: message })),
    }),
  view: (h, model) =>
    Select(h, {
      key: "select",
      props: {
        open: model.open,
        value: h.props.product.visible ? "visible" : "hidden",
        items: VISIBILITY_OPTIONS.map((option) => ({ ...option })),
      },
      onEmit: {
        RequestedOpen: () => VisibilitySelectMessage.RequestedOpenVisibility(),
        RequestedClose: () => VisibilitySelectMessage.RequestedCloseVisibility(),
        Picked: ({ value }) => VisibilitySelectMessage.PickedVisibility({ value: String(value) }),
        Settled: noop,
      },
      view: (select) =>
        h.div(
          SelectTrigger(h, select, { size: "sm" })
            .attr("aria-label", "Visibility")
            .class("w-auto min-w-0"),
          SelectPopup(h, select, {
            children: VISIBILITY_OPTIONS.map((option) =>
              SelectItem(h, select, { children: [option.label], value: option.value }),
            ),
          }),
        ),
    }),
});

export const VisibilitySelect = VisibilitySelectNoDeps.pipe(
  Component.provide(SetProductVisibility.layer),
);
