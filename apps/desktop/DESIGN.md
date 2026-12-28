# Desktop design system

The app is used at a shop counter, often on an old 4:3 screen, by someone who is
looking at a customer. Two questions settle most decisions: can they see what to
do without thinking, and does the same thing look the same everywhere?

The tokens are in `src/styles.css`, the parts in `src/ui/` and
`src/components/`. The `anti-slop/no-off-scale-classes` lint rule rejects
classes outside the scales below, and Tailwind has no class for most of them.

## Space

- Steps are 2, 4, 8, 12, 16, 24, 32 and 48px (`0.5 1 2 3 4 6 8 12`).
- 16px is the page margin, the gap between cards, and the distance from a card's
  edge to anything in it. Titles, fields and the first table column line up.
- 8px separates things that belong together, 4px a label from its value.
- Use `gap` on the parent. Never cancel padding with a negative margin.

## Containers

- `Card` is the only container: 1px border, 12px corners, 48px title row, 16px
  inset. Pass `flush` when the content is a table, chart or list.
- `CardGrid` puts figures side by side, split by hairlines.
- Don't nest cards or put a border around something a card already contains.
  Inside a card, use a `Separator` or space.
- Only things that float have a shadow, `shadow-overlay`.

## The top of the window

- There is no title bar. The sidebar and the page both run to the top edge.
- `PageHeader` is the page's top row: 48px, always visible, and it moves the
  window. It keeps clear of the window buttons on every system, so put the title
  first and the actions last and don't position anything there by hand.
- A page opened from a list starts with `BackButton`.
- Search, navigation and sync problems live in the sidebar.
- A screen without a `PageHeader` or sidebar needs a `WindowDragArea`.

## Corners

`rounded-sm` (4px) for small parts such as a badge or key, `rounded-md` (8px) for
controls and list items, `rounded-lg` (12px) for cards and overlays.
`rounded-full` is for dots, avatars, switches and bars.

## Controls

| Height | Size    | Where                                                     |
| ------ | ------- | --------------------------------------------------------- |
| 32px   | default | Pages, forms, sheets and dialogs                          |
| 28px   | `sm`    | Card title rows, table rows, toasts                       |
| 40px   | `lg`    | The one action a screen exists for, such as Complete sale |

- Buttons on one row have one height.
- One `default` (filled) button per view: the likely next step. Others are
  `outline`, quiet ones in rows and headers `ghost`. `destructive` is only for
  confirming something that can't be undone.
- Everything you type or pick in uses the `field` utility, through `Input`,
  `InputGroup`, `NumberField`, `Textarea` or `SelectTrigger`.
- An icon alone needs an `aria-label` and a `title` or tooltip.
- `focus-ring` is the only focus mark. `touch-target` grows small controls to
  44px on touch screens without moving anything.

## Tables

- `DataTable` in a `ListView` for a page's list; `Table` in a `flush` `Card`
  elsewhere. Headers are 32px, rows 40px.
- Numbers and their headers align right with `tabular-nums`; text aligns left.
- Mark the one column that takes spare width `text`; it truncates. Mark a column
  people can do without `hideBelow`; it goes when the table itself gets narrow,
  so an open sidebar counts.

## Status

- In a row or list: a dot and plain text, `StatusLabel` or `ToneLabel`.
- Beside a title: `StatusBadge` or `ToneBadge`.
- Red is wrong or out, amber needs action soon, green is fine, blue is for
  information, grey is inactive. Never use colour alone.
- `Meter` shows a share of a whole, `Progress` shows work under way.

## Type and icons

- Inter, 400 and 500. 14px is the default, 12px for secondary text and table
  headers, 16px for empty-state titles and small figures, 18px for page titles,
  24px for the one figure that matters.
- Hierarchy comes from `text-muted-foreground` and weight before size.
- `Icon` draws Hugeicons at 16px, 20px in empty states.

## Screen sizes

The window is at least 800x600. Write the 800px layout first, then `lg:` (1024px)
and `xl:` (1280px); there are no other breakpoints. Square and wide windows both
matter: check 800x600, 1024x768, 1280x1024 and 1920x1080, in light and dark.
