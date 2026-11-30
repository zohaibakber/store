import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import * as Schema from "effect/Schema";

import { Icon } from "@/components/Icon";
import { Brand } from "@/components/Loading";
import { workspaceChoice, workspaceIcon, workspaceName } from "@/domain/WorkspaceLabel";
import { SessionProvider, SessionProviderRequests } from "@/session/SessionProvider";
import { Button } from "@/ui/Button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
} from "@/ui/Menu";
import { PublishProvider, isMoving } from "@/workspace/PublishProvider";

const WorkspaceLogoMessage = UiSchema.TaggedEnum({
  RequestedOpenWorkspaceMenu: {},
  RequestedCloseWorkspaceMenu: {},
  PickedWorkspace: { value: Schema.String },
});

const noop = () => undefined;

export const WorkspaceLogo = Html.component({
  name: "WorkspaceLogo",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: WorkspaceLogoMessage,
  reads: { publish: PublishProvider, session: SessionProvider },
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    WorkspaceLogoMessage.match(message, {
      RequestedOpenWorkspaceMenu: () => $.evolve({ open: true }),
      RequestedCloseWorkspaceMenu: () => $.evolve({ open: false }),
      PickedWorkspace: ({ value }) =>
        value === "local" || value === "organization"
          ? $.evolve({ open: false }).send(
              SessionProvider,
              SessionProviderRequests.RequestedSelectWorkspace({ active: value }),
            )
          : $.evolve({ open: false }),
    }),
  view: (h, model) => {
    const { workspace, workspaces } = h.reads.session;
    const moving = isMoving(h.reads.publish);
    const name = workspaceName(workspace);
    const mark = h.span
      .class(
        "flex min-w-0 items-center gap-2 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0",
      )
      .children(
        Brand(h, "size-6 shrink-0 rounded-sm"),
        h.span.class("truncate font-medium group-data-[collapsible=icon]:hidden").children(name),
      );
    if (workspace._tag === "None" || workspaces.length < 2) return mark;
    const items = workspaces.map((open) => ({
      label: workspaceName(open),
      value: workspaceChoice(open),
      checked: workspaceChoice(open) === workspaceChoice(workspace),
    }));
    return Menu(h, {
      key: "workspaces",
      props: { open: model.open && !moving, items, align: "start" },
      onEmit: {
        RequestedOpen: () => WorkspaceLogoMessage.RequestedOpenWorkspaceMenu(),
        RequestedClose: () => WorkspaceLogoMessage.RequestedCloseWorkspaceMenu(),
        Picked: ({ value }) => WorkspaceLogoMessage.PickedWorkspace({ value }),
        Highlighted: noop,
        RequestedQuery: noop,
        Settled: noop,
      },
      view: (menu) =>
        h.div.class("min-w-0").children(
          menu
            .trigger({
              element: Button(h, { size: "sm", variant: "ghost" })
                .attr("aria-label", `Workspace: ${name}. Switch workspace`)
                .attr("disabled", moving ? "" : undefined)
                .class(
                  "-ms-2 min-w-0 shrink justify-start group-data-[collapsible=icon]:ms-0 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center",
                ),
            })
            .children(
              mark,
              Icon(h, UnfoldMoreIcon, { class: "group-data-[collapsible=icon]:hidden" }).attr(
                "aria-hidden",
                "true",
              ),
            ),
          MenuPopup(h, menu, {
            children: [
              MenuGroup(h, menu, { group: "workspace" }).children(
                MenuGroupLabel(h, menu, { group: "workspace" }).children("Workspace"),
                MenuRadioGroup(h, menu).children(
                  workspaces.map((open) =>
                    MenuRadioItem(h, menu, {
                      children: [
                        h.span
                          .class("flex min-w-0 items-center gap-2")
                          .children(
                            Icon(h, workspaceIcon(open)).attr("aria-hidden", "true"),
                            h.span.class("truncate").children(workspaceName(open)),
                          ),
                      ],
                      value: workspaceChoice(open),
                    }),
                  ),
                ),
              ),
            ],
          }),
        ),
    });
  },
});
