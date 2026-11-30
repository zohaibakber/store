import { UiSchema, Validation, type View } from "@effect/ui";
import { fieldValidationProps } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import {
  Add01Icon,
  Delete02Icon,
  InformationCircleIcon,
  Mail01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { barY, defineChart, lineY } from "@tanstack/charts";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

import { Chart, chartTheme } from "@/components/Chart";
import {
  DataTable,
  DataTablePagination,
  nextSort,
  type DataTableColumn,
  type SortState,
} from "@/components/DataTable";
import { Icon } from "@/components/Icon";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/ui/Alert";
import { Avatar } from "@/ui/Avatar";
import { Badge } from "@/ui/Badge";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/ui/Breadcrumb";
import { Button } from "@/ui/Button";
import { Calendar, RangeCalendar } from "@/ui/Calendar";
import { Checkbox } from "@/ui/Checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/Empty";
import { Field } from "@/ui/Field";
import { Fieldset } from "@/ui/Fieldset";
import { Form } from "@/ui/Form";
import {
  Frame,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/ui/Frame";
import { Group, GroupSeparator, GroupText } from "@/ui/Group";
import { Input } from "@/ui/Input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/ui/InputGroup";
import { Kbd, KbdGroup } from "@/ui/Kbd";
import { Label } from "@/ui/Label";
import { Meter } from "@/ui/Meter";
import { NumberField } from "@/ui/NumberField";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/ui/Pagination";
import { Progress } from "@/ui/Progress";
import { RadioGroup } from "@/ui/RadioGroup";
import { ScrollArea } from "@/ui/ScrollArea";
import { Separator } from "@/ui/Separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  SidebarWrapper,
} from "@/ui/Sidebar";
import { Skeleton } from "@/ui/Skeleton";
import { Spinner } from "@/ui/Spinner";
import { Switch } from "@/ui/Switch";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/ui/Table";
import { Tabs } from "@/ui/Tabs";
import { Textarea } from "@/ui/Textarea";

const NameValidation = Validation.make(
  {
    name: {
      required: "Name is required",
      rules: [Validation.Rule.minLength(3, "Use at least 3 characters")],
    },
  },
  { mode: "onChange" },
);

const SortKey = Schema.Struct({
  key: Schema.String,
  direction: Schema.Literals(["asc", "desc"]),
});

const Message = UiSchema.TaggedEnum({
  SelectedTab: { value: Schema.String },
  ToggledCheckbox: { checked: Schema.Boolean },
  ToggledSwitch: { checked: Schema.Boolean },
  PickedRadio: { value: Schema.String },
  CommittedCount: { value: Schema.NullOr(Schema.Number) },
  SortedTable: { key: Schema.String },
  PagedTable: { page: Schema.Number },
  UpdatedName: { value: Schema.String },
  SubmittedName: {},
  PickedDate: { date: Schema.DateTimeUtc },
  PickedRange: { start: Schema.DateTimeUtc, end: Schema.DateTimeUtc },
  RequestedMonth: { month: Schema.DateTimeUtc },
  RequestedSidebarOpen: { open: Schema.Boolean },
});

const today = DateTime.makeUnsafe("2026-11-26T00:00:00Z");

interface Product {
  readonly id: string;
  readonly name: string;
  readonly stock: number;
  readonly price: number;
}

const products: ReadonlyArray<Product> = [
  { id: "p1", name: "Paracetamol 500 mg", stock: 240, price: 120 },
  { id: "p2", name: "Amoxicillin 250 mg", stock: 12, price: 480 },
  { id: "p3", name: "Cetirizine 10 mg", stock: 96, price: 210 },
  { id: "p4", name: "Omeprazole 20 mg", stock: 0, price: 350 },
  { id: "p5", name: "Ibuprofen 400 mg", stock: 64, price: 180 },
];

const PAGE_SIZE = 3;

const sortProducts = (rows: ReadonlyArray<Product>, sort: SortState | undefined) =>
  sort === undefined
    ? rows
    : [...rows].sort((left, right) => {
        const a = sort.key === "name" ? left.name : sort.key === "stock" ? left.stock : left.price;
        const b =
          sort.key === "name" ? right.name : sort.key === "stock" ? right.stock : right.price;
        const order = a < b ? -1 : a > b ? 1 : 0;
        return sort.direction === "asc" ? order : -order;
      });

const revenue = [
  { day: "Mon", value: 42 },
  { day: "Tue", value: 58 },
  { day: "Wed", value: 36 },
  { day: "Thu", value: 71 },
  { day: "Fri", value: 64 },
  { day: "Sat", value: 88 },
  { day: "Sun", value: 30 },
];

const barChart = defineChart(
  {
    marks: [
      barY(revenue, {
        id: "bars",
        x: (row) => row.day,
        y: "value",
        key: (row) => row.day,
        fill: "var(--chart-1)",
        maxThickness: 24,
        radius: 4,
      }),
    ],
    scales: {
      x: {
        scale: () => scaleBand<string>().paddingInner(0.24).paddingOuter(0.08),
        axis: { line: false, ticks: { size: 0, padding: 8, format: (value: string) => value } },
      },
      y: { scale: scaleLinear, nice: true, grid: true, axis: false },
    },
    theme: chartTheme,
  },
  { svgAnimation: false },
);

const lineChart = defineChart(
  {
    marks: [
      lineY(revenue, {
        id: "line",
        x: (row) => row.day,
        y: "value",
        stroke: "var(--chart-1)",
      }),
    ],
    scales: {
      x: {
        scale: () => scaleBand<string>().paddingInner(0.24).paddingOuter(0.08),
        axis: { line: false, ticks: { size: 0, padding: 8, format: (value: string) => value } },
      },
      y: { scale: scaleLinear, nice: true, grid: true, axis: false },
    },
    theme: chartTheme,
  },
  { svgAnimation: false },
);

export const StaticGallery = Html.component({
  name: "StaticGallery",
  model: Schema.Struct({
    tab: Schema.String,
    checked: Schema.Boolean,
    switched: Schema.Boolean,
    radio: Schema.String,
    count: Schema.NullOr(Schema.Number),
    sort: Schema.UndefinedOr(SortKey),
    page: Schema.Number,
    form: NameValidation.State,
    date: Schema.NullOr(Schema.DateTimeUtc),
    range: Schema.NullOr(Schema.Struct({ start: Schema.DateTimeUtc, end: Schema.DateTimeUtc })),
    month: Schema.DateTimeUtc,
    sidebarOpen: Schema.Boolean,
  }),
  message: Message,
}).make({
  init: () => ({
    tab: "overview",
    checked: true,
    switched: true,
    radio: "card",
    count: 3,
    sort: undefined,
    page: 0,
    form: NameValidation.init({ name: "" }),
    date: null,
    range: null,
    month: today,
    sidebarOpen: true,
  }),
  update: {
    SelectedTab: ($, { value }) => $.evolve({ tab: value }),
    ToggledCheckbox: ($, { checked }) => $.evolve({ checked }),
    ToggledSwitch: ($, { checked }) => $.evolve({ switched: checked }),
    PickedRadio: ($, { value }) => $.evolve({ radio: value }),
    CommittedCount: ($, { value }) => $.evolve({ count: value }),
    SortedTable: ($, { key }) => $.evolve({ sort: nextSort($.model.sort, key), page: 0 }),
    PagedTable: ($, { page }) => $.evolve({ page }),
    UpdatedName: ($, { value }) =>
      $.evolve({ form: NameValidation.change($.model.form, "name", value) }),
    SubmittedName: ($) => $.evolve({ form: NameValidation.submit($.model.form) }),
    PickedDate: ($, { date }) => $.evolve({ date }),
    PickedRange: ($, { start, end }) => $.evolve({ range: { start, end } }),
    RequestedMonth: ($, { month }) => $.evolve({ month }),
    RequestedSidebarOpen: ($, { open }) => $.evolve({ sidebarOpen: open }),
  },
  view: (h, model) => {
    const section = <C extends View.Children<typeof Message.Type>>(title: string, ...children: C) =>
      h.section
        .attr("class", "flex flex-col gap-3")
        .children(
          h.h3
            .attr("class", "text-xs font-medium tracking-wide text-muted-foreground uppercase")
            .children(title),
          h.div.attr("class", "flex flex-wrap items-start gap-3").children(children),
        );

    const buttons = section(
      "Button",
      ...(
        [
          "default",
          "outline",
          "secondary",
          "ghost",
          "destructive",
          "destructive-outline",
          "link",
        ] as const
      ).map((variant) => Button(h, { variant }).children(variant)),
      ...(["xs", "sm", "default", "lg", "xl"] as const).map((size) =>
        Button(h, { size }).children(size),
      ),
      Button(h, { size: "icon", variant: "outline" }).children(Icon(h, Add01Icon)),
      Button(h, { variant: "outline" }).children(Icon(h, Mail01Icon), "With icon"),
      Button(h, { loading: true }).children("Loading"),
      Button(h).attr("disabled", "").children("Disabled"),
      Button(h, { element: h.a.attr("href", "#/dev/kit"), variant: "link" }).children("As link"),
    );

    const badges = section(
      "Badge",
      ...(
        [
          "default",
          "secondary",
          "outline",
          "destructive",
          "error",
          "info",
          "success",
          "warning",
        ] as const
      ).map((variant) => Badge(h, { variant }).children(variant)),
      Badge(h, { size: "sm" }).children("sm"),
      Badge(h, { size: "lg" }).children("lg"),
    );

    const alerts = section(
      "Alert",
      ...(["default", "info", "success", "warning", "error"] as const).map((variant) =>
        Alert(h, { variant }).children(
          Icon(h, InformationCircleIcon),
          AlertTitle(h).children(`${variant} alert`),
          AlertDescription(h).children("Stock was counted twice for this week."),
          AlertAction(h).children(Button(h, { size: "xs", variant: "outline" }).children("Undo")),
        ),
      ),
    );

    const inputs = section(
      "Input, Textarea, Label",
      h.div.attr("class", "flex w-64 flex-col gap-2").children(
        Label(h).children("Email"),
        Input(h, {
          props: { value: "" },
          element: h.input.attr("placeholder", "name@example.com"),
        }),
        Input(h, { props: { value: "Small" }, size: "sm" }),
        Input(h, { props: { value: "Large" }, size: "lg" }),
        Input(h, { props: { value: "Disabled", disabled: true } }),
        Textarea(h, { element: h.textarea.attr("placeholder", "Notes") }),
      ),
      h.div.attr("class", "flex w-64 flex-col gap-2").children(
        InputGroup(h).children(
          InputGroupAddon(h, { align: "inline-start" }).children(Icon(h, Search01Icon)),
          InputGroupInput(h, {
            props: { value: "" },
            element: h.input.attr("placeholder", "Search"),
          }),
          InputGroupAddon(h, { align: "inline-end" }).children(Kbd(h).children("/")),
        ),
        InputGroup(h).children(
          InputGroupAddon(h, { align: "inline-start" }).children(InputGroupText(h).children("Rs")),
          InputGroupInput(h, { props: { value: "120" } }),
        ),
      ),
    );

    const controls = section(
      "Checkbox, Switch, RadioGroup",
      h.label.attr("class", "flex items-center gap-2 text-sm").children(
        Checkbox(h, {
          props: { checked: model.checked },
          onEmit: { Toggled: ({ checked }) => Message.ToggledCheckbox({ checked }) },
        }),
        "Checked",
      ),
      h.label
        .attr("class", "flex items-center gap-2 text-sm")
        .children(
          Checkbox(h, { key: "indeterminate", props: { checked: false, indeterminate: true } }),
          "Indeterminate",
        ),
      h.label
        .attr("class", "flex items-center gap-2 text-sm")
        .children(
          Checkbox(h, { key: "disabled", props: { checked: false, disabled: true } }),
          "Disabled",
        ),
      h.label.attr("class", "flex items-center gap-2 text-sm").children(
        Switch(h, {
          props: { checked: model.switched },
          onToggle: ({ checked }) => Message.ToggledSwitch({ checked }),
        }),
        "Switch",
      ),
      RadioGroup(h, {
        props: {
          value: model.radio,
          items: [{ value: "card" }, { value: "cash" }, { value: "credit", disabled: true }],
        },
        onEmit: { Picked: ({ value }) => Message.PickedRadio({ value }) },
        view: (group) => [
          h.label
            .attr("class", "flex items-center gap-2 text-sm")
            .children(group.radio("card"), "Card"),
          h.label
            .attr("class", "flex items-center gap-2 text-sm")
            .children(group.radio("cash"), "Cash"),
          h.label
            .attr("class", "flex items-center gap-2 text-sm")
            .children(group.radio("credit"), "Credit (disabled)"),
        ],
      }),
    );

    const numbers = section(
      "NumberField",
      h.div.attr("class", "flex w-40 flex-col gap-2").children(
        NumberField(h, {
          props: { value: model.count, min: 0, max: 10 },
          onEmit: (event) =>
            event._tag === "Committed" ? Message.CommittedCount({ value: event.value }) : undefined,
        }),
        NumberField(h, { key: "sm", props: { value: 5 }, size: "sm" }),
        NumberField(h, { key: "lg", props: { value: 7 }, size: "lg" }),
      ),
    );

    const field = (() => {
      const state = NameValidation.validate(model.form).fields.name;
      return section(
        "Field, Fieldset, Form (validated)",
        Form(h, {
          onEmit: { Submitted: () => Message.SubmittedName() },
          children: [
            Fieldset(h, {
              view: ({ legend }) => [
                legend.children("Supplier"),
                Field(h, {
                  props: { ...fieldValidationProps(state), described: true },
                  view: (f) => [
                    f.label.children("Name"),
                    Input(h, {
                      props: { value: state.value },
                      onUpdate: ({ value }) => Message.UpdatedName({ value }),
                      element: f.control(h.input),
                    }),
                    f.description.children("At least 3 characters"),
                    f.error?.children(state._tag === "Invalid" ? state.errors.join(", ") : ""),
                  ],
                }),
                Button(h).attr("type", "submit").children("Save"),
              ],
            }),
          ],
        }),
      );
    })();

    const tabs = section(
      "Tabs",
      ...(["default", "underline"] as const).map((variant) =>
        Tabs(h, {
          key: variant,
          variant,
          props: {
            value: model.tab,
            tabs: [{ value: "overview" }, { value: "activity" }, { value: "settings" }],
          },
          onEmit: { Selected: ({ value }) => Message.SelectedTab({ value }) },
          view: (t) => [
            t.list.children(
              t.tab("overview").children("Overview"),
              t.tab("activity").children("Activity"),
              t.tab("settings").children("Settings"),
            ),
            t.panel("overview")?.children("Overview panel"),
            t.panel("activity")?.children("Activity panel"),
            t.panel("settings")?.children("Settings panel"),
          ],
        }),
      ),
    );

    const progress = section(
      "Progress, Meter, Skeleton, Spinner, Avatar",
      h.div.attr("class", "flex w-64 flex-col gap-3").children(
        Progress(h, { props: { value: 62 } }),
        Progress(h, {
          key: "labelled",
          props: { value: 30 },
          view: (p) => [
            h.div
              .attr("class", "flex justify-between")
              .children(p.label.children("Syncing"), p.value),
            p.track.children(p.indicator),
          ],
        }),
        Meter(h, { props: { value: 72 } }),
      ),
      h.div
        .attr("class", "flex w-64 flex-col gap-2")
        .children(
          Skeleton(h).attr("class", "h-4 w-40"),
          Skeleton(h).attr("class", "h-4 w-56"),
          Skeleton(h).attr("class", "h-20 w-full"),
        ),
      Spinner(h).attr("class", "size-5"),
      Avatar(h, { key: "initials", props: {}, fallback: ["ZA"] }),
      Avatar(h, { key: "broken", props: { src: "missing.png" }, alt: "Missing", fallback: ["MI"] }),
    );

    const layout = section(
      "Separator, Group, Kbd, Breadcrumb, Pagination",
      h.div
        .attr("class", "flex w-full flex-col gap-3")
        .children(
          Separator(h, {}),
          Group(h, {}).children(
            Button(h, { variant: "outline" }).children("One"),
            GroupSeparator(h, {}),
            Button(h, { variant: "outline" }).children("Two"),
            GroupText(h).children("Text"),
          ),
          KbdGroup(h).children(Kbd(h).children("Ctrl"), Kbd(h).children("B")),
          Breadcrumb(h).children(
            BreadcrumbList(h).children(
              BreadcrumbItem(h).children(BreadcrumbLink(h).attr("href", "#/").children("Home")),
              BreadcrumbSeparator(h),
              BreadcrumbItem(h).children(BreadcrumbEllipsis(h)),
              BreadcrumbSeparator(h),
              BreadcrumbItem(h).children(BreadcrumbPage(h).children("Products")),
            ),
          ),
          Pagination(h).children(
            PaginationContent(h).children(
              PaginationItem(h).children(PaginationPrevious(h)),
              PaginationItem(h).children(PaginationLink(h, {}).children("1")),
              PaginationItem(h).children(PaginationLink(h, { isActive: true }).children("2")),
              PaginationItem(h).children(PaginationEllipsis(h)),
              PaginationItem(h).children(PaginationNext(h)),
            ),
          ),
        ),
    );

    const frames = section(
      "Frame, Empty",
      Frame(h)
        .attr("class", "w-80")
        .children(
          FrameHeader(h).children(
            FrameTitle(h).children("Frame title"),
            FrameDescription(h).children("Frame description"),
          ),
          FramePanel(h).children("Panel body"),
          FrameFooter(h).children("Footer"),
        ),
      Empty(h)
        .attr("class", "w-80 border border-dashed")
        .children(
          EmptyHeader(h).children(
            EmptyMedia(h, { variant: "icon" }).children(Icon(h, Delete02Icon)),
            EmptyTitle(h).children("Nothing here"),
            EmptyDescription(h).children("Add a product to get started."),
          ),
          EmptyContent(h).children(Button(h, { size: "sm" }).children("Add product")),
        ),
    );

    const columns: ReadonlyArray<DataTableColumn<typeof Message.Type, Product>> = [
      { key: "name", title: "Name", sortable: true, cell: (row) => row.name },
      {
        key: "stock",
        title: "Stock",
        sortable: true,
        align: "end",
        cell: (row) => String(row.stock),
      },
      {
        key: "price",
        title: "Price",
        sortable: true,
        align: "end",
        cell: (row) => `Rs ${row.price}`,
      },
    ];
    const sorted = sortProducts(products, model.sort);
    const pageRows = sorted.slice(model.page * PAGE_SIZE, (model.page + 1) * PAGE_SIZE);

    const tables = section(
      "Table, DataTable",
      Table(h).children(
        TableCaption(h).children("Products"),
        TableHeader(h).children(
          TableRow(h).children(TableHead(h).children("Name"), TableHead(h).children("Stock")),
        ),
        TableBody(h).children(
          TableRow(h).children(TableCell(h).children("Paracetamol"), TableCell(h).children("240")),
          TableRow(h).children(TableCell(h).children("Cetirizine"), TableCell(h).children("96")),
        ),
        TableFooter(h).children(
          TableRow(h).children(TableCell(h).children("Total"), TableCell(h).children("336")),
        ),
      ),
      h.div.attr("class", "w-full max-w-2xl").children(
        DataTable(h, {
          columns,
          rows: pageRows,
          rowKey: (row) => row.id,
          sort: model.sort,
          onSort: (key) => Message.SortedTable({ key }),
          footer: FrameFooter(h).children(
            DataTablePagination(h, {
              page: model.page,
              pageSize: PAGE_SIZE,
              rowCount: products.length,
              onPrevious: Message.PagedTable({ page: model.page - 1 }),
              onNext: Message.PagedTable({ page: model.page + 1 }),
            }),
          ),
        }),
      ),
    );

    const calendars = section(
      "Calendar, RangeCalendar",
      Calendar(h, {
        key: "single",
        props: { month: model.month, today, value: model.date },
        onEmit: {
          Picked: ({ date }) => Message.PickedDate({ date }),
          RequestedMonth: ({ month }) => Message.RequestedMonth({ month }),
        },
      }),
      RangeCalendar(h, {
        key: "range",
        props: { month: model.month, today, value: model.range },
        onEmit: {
          Picked: ({ start, end }) => Message.PickedRange({ start, end }),
          RequestedMonth: ({ month }) => Message.RequestedMonth({ month }),
        },
      }),
    );

    const charts = section(
      "Chart",
      h.div.attr("class", "w-96").children(
        Chart(h, {
          ariaLabel: "Revenue by weekday",
          class: "aspect-auto h-40",
          definition: barChart,
          height: 160,
        }),
      ),
      h.div.attr("class", "w-96").children(
        Chart(h, {
          ariaLabel: "Revenue trend",
          class: "aspect-auto h-40",
          definition: lineChart,
          height: 160,
        }),
      ),
    );

    const scroll = section(
      "ScrollArea",
      h.div.attr("class", "h-32 w-64 rounded-lg border").children(
        ScrollArea(h, {
          children: [
            h.div
              .attr("class", "flex flex-col gap-2 p-3")
              .children(Array.from({ length: 12 }, (_, index) => h.p.children(`Row ${index + 1}`))),
          ],
          scrollFade: true,
        }),
      ),
    );

    const sidebar = section(
      "Sidebar",
      h.div
        .attr(
          "class",
          "h-80 w-full max-w-3xl overflow-hidden rounded-xl border [transform:translateZ(0)]",
        )
        .children(
          SidebarProvider(h, {
            props: { open: model.sidebarOpen },
            onEmit: { RequestedOpen: ({ open }) => Message.RequestedSidebarOpen({ open }) },
            view: (sb) =>
              SidebarWrapper(h)
                .attr("class", "h-full min-h-0")
                .children(
                  Sidebar(h, {
                    state: sb.state,
                    collapsible: "icon",
                    children: [
                      SidebarHeader(h).children(
                        h.div.attr("class", "px-2 font-medium").children("Store"),
                      ),
                      SidebarContent(h, {
                        children: [
                          SidebarGroup(h).children(
                            SidebarGroupContent(h).children(
                              SidebarMenu(h).children(
                                SidebarMenuItem(h).children(
                                  SidebarMenuButton(h, { isActive: true }).children(
                                    Icon(h, Search01Icon),
                                    h.span.children("Products"),
                                  ),
                                  SidebarMenuBadge(h).children("12"),
                                ),
                                SidebarMenuItem(h).children(
                                  SidebarMenuButton(h).children(
                                    Icon(h, Mail01Icon),
                                    h.span.children("Orders"),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      }),
                      SidebarFooter(h).children(
                        h.div.attr("class", "px-2 text-xs").children("v0.3"),
                      ),
                      SidebarRail(h, { key: "rail" }),
                    ],
                  }),
                  SidebarInset(h).children(
                    h.div
                      .attr("class", "flex items-center gap-2 border-b p-2")
                      .children(SidebarTrigger(h, { key: "trigger" }), "Content"),
                  ),
                ),
          }),
        ),
    );

    return h.section
      .attr("data-gallery", "static")
      .attr("class", "flex flex-col gap-8")
      .children(
        h.h2.attr("class", "text-lg font-medium").children("Static"),
        buttons,
        badges,
        alerts,
        inputs,
        controls,
        numbers,
        field,
        tabs,
        progress,
        layout,
        frames,
        tables,
        calendars,
        charts,
        scroll,
        sidebar,
      );
  },
});
