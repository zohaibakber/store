import { OrganizationName, OrganizationRole } from "@store/auth";
import { OrganizationId } from "@store/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Command, Component, UiSchema, Validation } from "effect/ui";
import { Html } from "effect/ui/html";

import { FormField } from "@/components/FormField";
import { FrameCard } from "@/components/FrameCard";
import { ShellClient } from "@/platform/ShellClient";
import { SessionProvider } from "@/session/SessionProvider";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Input } from "@/ui/Input";
import { Toast, ToastProvider } from "@/ui/Toast";

const UNEXPECTED = "Something went wrong. Try again.";

const NAME_PROBLEM = "Give the store a name.";

const ProfileValidation = Validation.make({
  name: {
    required: NAME_PROBLEM,
    rules: [
      [(name) => name.trim().length >= 2, NAME_PROBLEM],
      [(name) => name.trim().length <= 60, "Use 60 characters or fewer."],
    ],
  },
});

const ProfileFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  SubmittedProfile: {},
  SucceededUpdateOrganization: {},
  FailedUpdateOrganization: { message: Schema.String, quiet: Schema.Boolean },
});

const decodeOrganizationId = Schema.decodeUnknownEffect(OrganizationId);
const decodeOrganizationName = Schema.decodeUnknownEffect(OrganizationName);

class UpdateOrganization extends Command.Service<UpdateOrganization>()(
  "settings/UpdateOrganization",
  { args: { organizationId: Schema.String, name: Schema.String }, success: ProfileFormMessage },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      ShellClient,
      (shell) =>
        ({ name, organizationId }) =>
          Effect.all({
            organizationId: decodeOrganizationId(organizationId),
            name: decodeOrganizationName(name),
          }).pipe(
            Effect.flatMap((input) => shell.AuthUpdateOrganization({ input })),
            Effect.andThen(shell.AuthRenew()),
            Effect.match({
              onFailure: (failure) =>
                failure._tag === "SchemaError"
                  ? ProfileFormMessage.FailedUpdateOrganization({
                      message: "Enter a valid organization name.",
                      quiet: false,
                    })
                  : failure._tag === "ServerRequestFailed"
                    ? ProfileFormMessage.FailedUpdateOrganization({
                        message: failure.message.trim() || UNEXPECTED,
                        quiet: failure.unreachable,
                      })
                    : ProfileFormMessage.FailedUpdateOrganization({
                        message: UNEXPECTED,
                        quiet: false,
                      }),
              onSuccess: () => ProfileFormMessage.SucceededUpdateOrganization(),
            }),
          ),
    ),
  );
}

const ProfileFormNoDeps = Html.component({
  name: "OrganizationProfileForm",
  props: Schema.Struct({
    organizationId: Schema.String,
    initialName: Schema.String,
    role: OrganizationRole,
  }),
  model: Schema.Struct({ form: ProfileValidation.State, saving: Schema.Boolean }),
  message: ProfileFormMessage,
  restore: false,
}).make({
  init: ($) => ({
    form: ProfileValidation.init({ name: $.props.initialName }),
    saving: false,
  }),
  update: ($, message) =>
    ProfileFormMessage.match(message, {
      UpdatedName: ({ name }) =>
        $.evolve({ form: (form) => ProfileValidation.change(form, "name", name) }),
      SubmittedProfile: () => {
        const form = ProfileValidation.submit($.model.form);
        return Option.match(ProfileValidation.validate(form).value, {
          onNone: () => $.evolve({ form }),
          onSome: ({ name }) =>
            $.model.saving
              ? $.model
              : $.set({ form, saving: true }).run(
                  UpdateOrganization.make({
                    organizationId: $.props.organizationId,
                    name: name.trim(),
                  }),
                ),
        });
      },
      SucceededUpdateOrganization: () =>
        $.evolve({ saving: false }).send(
          ToastProvider,
          Toast.success({ id: "organization-updated", title: "Organization updated" }),
        ),
      FailedUpdateOrganization: ({ message, quiet }) =>
        quiet
          ? $.evolve({ saving: false })
          : $.evolve({ saving: false }).send(
              ToastProvider,
              Toast.error({ id: "organization-update-failed", title: message }),
            ),
    }),
  view: (h, model) => {
    const field = ProfileValidation.validate(model.form).fields.name;
    return FrameCard(h, {
      title: "Organization",
      action: [Badge(h, { variant: "secondary" }).children(h.props.role)],
      children: [
        h.form
          .attr("novalidate", "")
          .class("grid gap-4")
          .on("submit", ProfileFormMessage.SubmittedProfile())
          .children(
            FormField(h, {
              id: "organization-name",
              label: "Name",
              error: field._tag === "Invalid" ? field.errors[0] : undefined,
              control: ({ control }) => [
                Input(h, {
                  props: { value: model.form.values.name },
                  onUpdate: ({ value }) => ProfileFormMessage.UpdatedName({ name: value }),
                  element: control(
                    h.input.attrs({
                      placeholder: "e.g. Ali's Pharmacy",
                    }),
                  ),
                }),
              ],
            }),
            h.div
              .class("flex justify-end")
              .children(
                Button(h, { loading: model.saving, size: "sm" })
                  .attr("type", "submit")
                  .children("Save changes"),
              ),
          ),
      ],
    });
  },
});

const ProfileForm = ProfileFormNoDeps.pipe(Component.provide(UpdateOrganization.layer));

export const OrganizationSettings = Html.component({
  name: "OrganizationSettings",
  model: Schema.Null,
  message: Schema.Never,
  reads: { session: SessionProvider },
  restore: false,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { snapshot } = h.reads.session;
    const organization = snapshot.status === "authenticated" ? snapshot.activeOrganization : null;
    if (organization === null) return h.div.class("contents");
    if (organization.role !== "owner" && organization.role !== "admin") {
      return FrameCard(h, {
        title: "Organization",
        action: [Badge(h, { variant: "secondary" }).children(organization.role)],
        children: [
          h.p.class("truncate text-sm font-medium").children(organization.name),
          h.p
            .class("text-sm text-muted-foreground")
            .children("Only an owner or admin can change these details."),
        ],
      });
    }
    return ProfileForm(h, {
      key: organization.id,
      props: {
        organizationId: organization.id,
        initialName: organization.name,
        role: organization.role,
      },
    });
  },
});
