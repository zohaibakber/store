# desktop

The window and the frame every screen sits in.

## The four areas

Most screens belong to an area, and an area owns its file and every `<area>_*.blood` beside it:

| Area       | Screens                                                                          |
| ---------- | -------------------------------------------------------------------------------- |
| `catalog`  | products, a product, its form and stock, categories                              |
| `sales`    | New Sale and its drafts, invoices, receipts, the receipt settings                |
| `buying`   | purchases, a purchase order, deliveries, suppliers, restock                      |
| `insights` | Home, forecasts, the stock plan on a product's page, and search (`search.blood`) |

`catalog.blood` holds the area's `CatalogScreen`, `CatalogMsg`, `CatalogRead`, `CatalogAnswer` and
`CatalogCommand`, and the functions the frame calls:

| Function                             | Runs on    | Does                                                        |
| ------------------------------------ | ---------- | ----------------------------------------------------------- |
| `catalog_start`                      | window     | makes the state a route opens with                          |
| `catalog_draw`, `_overlay`           | window     | draw the page, and the dialog or sheet over it              |
| `catalog_title`, `_actions`          | window     | the page's top row                                          |
| `catalog_update`, `_done`            | window     | take a message, or how a job went, and ask for more work    |
| `catalog_reads`, `_focus`, `_dialog` | window     | what is needed, where the keyboard goes, which dialog is up |
| `catalog_tags`, `_answer`            | read lane  | what a read depends on, and its answer                      |
| `sales_answered`                     | window     | acts on what a read just answered                           |
| `catalog_run`                        | write lane | runs a command                                              |

So a new screen in an area changes only that area's files. The frame's own screens (sign-in, lock,
staff, account, general) are arms of `ScreenState` in `screens.blood`.

The state is made on arrival and gone on leaving. A message for a screen that has gone is dropped.
Blood cannot change an enum's payload in place, so take the state out, change it and put it back.
Private function names are shared by the whole package, so start them with the area's name or make them
specific. Drawing gets the page's width from `kit.page_width(v.width())`.

A field's id is `kit.field_id(base.child(key).child("control"))`. A wrong id focuses nothing and says
nothing, so try it.

## Data and work

Drawing and `update` never touch SQLite, the network, printers or the keyring. `update` asks through
`Turn`, and five forked lanes do the work, answer with a message and wake the window (`kit.wake`):

| Ask         | Lane                         | For                                                      |
| ----------- | ---------------------------- | -------------------------------------------------------- |
| `_reads`    | reads (`lanes.blood`)        | a `Read`; asked again when one of its tags changes       |
| `t.run`     | writes (`lanes.blood`)       | a `Command`, in order; `saved(change)` says what changed |
| `t.ask`     | device (`lane_device.blood`) | printers, saving a file, opening a link                  |
| `t.request` | network (`lane_net.blood`)   | the accounts server                                      |
| `t.browse`  | browser (`lane_net.blood`)   | waiting for Google                                       |

`t.go`, `t.replace` (rewrites the page's own route and keeps its state), `t.focus`, `t.toast` and `t.after` (a message back after some milliseconds, dropped if the page has changed) need no lane.

- Any screen may use the shared reads: `Categories`, `Suppliers`, `Products`, `Matches` (a product
  search) and `Kept`.
- `Command.Keep` and `Read.Kept` remember text on this device. Sales begun are in `Model.drafts`, which
  the `sales` functions get to change, because they outlive the screen.
- Look an answer up with `m.answer(read)`. `None` is still loading, and `Failed` says why.
- A timer message does not redraw the window by itself. `step` in `main.blood` marks the model stale for
  the ones there are.
- Sync plugs in as one more fork that posts `Msg.Changed(tags)`.
- A package with tables adds its schema to `migrations` in `main.blood`.

## Running

| Variable         | Meaning                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `STORE_STUB`     | Sign in without a server, print to nowhere, and save files as `saved` in the data folder. |
| `STORE_DATA_DIR` | Keep data and logs here.                                                                  |
| `STORE_AUTH_URL` | The accounts server.                                                                      |
| `STORE_FONTS`    | The bundled fonts, normally `pkg/kit/fonts`.                                              |
| `STORE_TIMING`   | Print the time to the first frame.                                                        |

With `STORE_STUB` no browser opens for Google. Finish the sign-in by calling the address the app
listens on (find the port with `ss -ltnp`): `curl "http://127.0.0.1:<port>/callback?code=abc"`.
