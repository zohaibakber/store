# Where the port stands

As of 30 December 2026. `main` is untouched: merging there deploys production and publishes a desktop release, so keep this work on `blood`.

`blood check` is clean and every package's tests pass. `insights`, `purchasing` and `staff` were run beside the TypeScript on generated cases and agree with it. For `shop`, `authority` and `access`, matching JSON and hashes still rest on fixed vectors from the TypeScript's tests and on values computed separately in Python. Nothing here has been deployed. The desktop app has run against today's accounts and sync Workers on a development machine (see Proven against the real Workers).

## Ported

- **`shop`**: records, stock, sales, purchasing, and the commands that change them.
- **`authority`**: registering replicas, deciding commands once, receipts, pulls, digests, snapshots, imports, and pruning old log entries.
- **`access`**: today's ES256 access tokens, signed and checked.
- **`account`**: registering, passwords, one-time codes, sessions, Google sign-in, renaming an organization, rate limits, and the HTTP routes for all of it.
- **`purchasing`**: the text of a purchase order and its WhatsApp link.
- **`insights`**: demand forecasts, stock plans, alerts, and sales summaries.
- **`analytics`**: the home figures, stock plans and restock list, worked out in memory in under half a second for 200,000 sold lines. Nothing is stored.
- **`staff`**: PINs, roles, lockout, the recovery code, and the idle lock.
- **`remote`**: talking to the accounts and sync servers, keeping a session fresh, and the live socket.
- **`receipt`**: invoices as PDF, on A4 and on 80 mm and 58 mm rolls.
- **`platform`**: printing, file dialogs, opening links, folders, and the address Google sign-in returns to.
- **`replica`**: the device's copy of a shop: commands applied at once and queued, the server's commits, snapshots, and digest checks. A shop without an account decides its own commands for good, and can later be moved to one. A long queue of unsent commands is still slow to catch up.
- **`adopt`**: today's files brought over, read from a private copy and written in one step. It keeps shops that never signed in, commands the server has not answered, and staff. A signed-in shop with unsent commands downloads its records again and then sends them.
- **`sync`**: keeps a device's shop equal to the server: sends queued commands once, pulls, repairs from snapshots, listens to the live socket, and moves a shop without an account to one. Three simulated tills over a network that drops, repeats and reorders messages, against the real `authority`, end up equal over 200 random runs. The desktop runs it.
- **`inventory`**: what the screens read and every change a person can make. It agreed with the TypeScript on 455 reads and 63 commands over the same shop.
- **`backup`**: a copy of a shop taken while it is open, and restoring one so that a crash at any moment leaves either the old shop or the new one.
- **`update`** and `tools/package`: a Windows installer and a Linux AppImage that today's app can update to, and the check, download and install of later ones. GitHub builds both and tries an install over today's app (`.github/workflows/blood-package.yml`). Nothing is published. The files are unsigned, as today, so Windows warns about them.
- **`kit`**: the desktop app's buttons, fields, lists, table, dialogs, theme, icons and fonts.
- **`desktop`**: the whole app. It takes over today's files on first start, keeps one file per shop, and joins sign-in, sync, moving a shop to an account, backups, restoring and updates. The window reads the open shop's file on its own thread before each frame. Every write goes through one queue, the shop task, which waits for the window to let go of a file before swapping it.

## The remote server

The accounts Worker, with D1 and Google sign-in, stays in TypeScript, and Alchemy keeps deploying both Workers. Its contracts in `packages/auth` and `packages/contracts` are what the device has to speak.

The sync server's rules can run in Blood where its data is. Blood compiles to WebAssembly, a Durable Object can run that, and its SQLite answers synchronously, as `sql.Db` expects. On 28 December `shop` and `authority` ran unchanged in a local Durable Object: 757 KB (270 KB compressed), 303 sales and one refused halfway, all correct. The runtime refuses `SAVEPOINT`, so the host has to take back a refused command's writes itself. `edge` is being built from that, with a copy of each shop from the old object to a new one. Until it is proven and deployed, the TypeScript object serves.

The server's half of `account` and `access` has no user.

## Proven against the real Workers

On 30 December, with `alchemy dev --stage blood` and two copies of the app on one new account: signing up, signing in on a second till, a product and its stock appearing on the other till within seconds, and a till warned of low stock as soon as the other sold. One till was cut off and both sold the last two units. After reconnecting, the first sale stood, the second was refused, the person was told which and why, and both tills agreed.

Google sign-in has only been tried against a pretend server.

## Left, in a sensible order

1. Whatever today's app can do and this one can't, found by going through both.
2. A sale the server refuses disappears with its invoice. The person is told, but a customer may hold its receipt, so the refused invoice should stay readable.
3. An unfinished sale and the invoice made from it are saved in two steps. The invoice takes the sale's id, so finishing twice makes one invoice, but one step would be simpler.
4. Looks and comfort, once the app does everything.

## Deploy before the new app ships

- **Google sign-in.** Blood's `ui` can't receive a `com.tabaaq.desktop:` link, so the app listens on `http://127.0.0.1:<port>/callback` for the answer. The accounts Worker allows that address from the `google-loopback-redirect` branch on.
- **Live updates.** Blood's WebSocket client can offer one subprotocol, and today's app offers two, the second carrying the token. The API Worker also takes the token from an `Authorization` header from the `live-authorization-header` branch on.

## Windows

GitHub checks every push to `blood` on Windows: the type check, all tests, and the widget gallery and the app opened and photographed (`.github/workflows/blood-windows.yml`). Sign-in storage (DPAPI), links, file dialogs, folders and dark mode are written. Receipts are drawn straight to the printer, and the tests print two to "Microsoft Print to PDF" (the `printed` artifact).

A person at a Windows computer still has to try printing on a real roll printer, the file dialogs, and staying signed in after a restart. An `.exe` can only be linked on Windows, because that needs Microsoft's SDK.

## Decisions to make

- **The desktop window.** Blood's `ui` is at its best on macOS. On Linux it needs Vulkan and Clang 19. Windows is called experimental, but draws our widgets correctly. No printing or automatic updates turned up in it. Keeping Electron avoids that and leaves the window in TypeScript.
- **Error reports.** There is no Sentry package. `otel` sends traces and logs instead.

## Worth knowing about Blood 0.0.26

- A generic function over `ui.View<Msg>` may need `Msg: std.Storable`, above all one handed a message by a closure. Without it the error is a misleading "writes through a read borrow".
- A `main` in a package that another member depends on is not a program root and can't provide services. Put a program in its own package, as `gallery` is.
- Two desktop apps by Blood's makers are worth reading: [`switchblade`](https://github.com/anomalyco/switchblade), MIT, for services, updates and a Windows installer, and [`crypt`](https://github.com/anomalyco/crypt), which has no licence, so read it and copy nothing.
- Statements in a transaction must run under `provide { sql.InTx(tx.id()) }`, or they wait for the transaction and fail `Busy`.
- `std.path.parent`, `file_name` and `extension` split on `/` only. For a path that may be a Windows one, use `std.path.OsPath`.
- Opening a database to write makes `bsqlite` walk the whole file: 0.8 to 1.8 seconds for 200,000 sold lines. `OpenOptions.trusted` skips that.
- One query may hold 128 MiB. Join large tables in Blood.
- `bsqlite` scans the whole table for `IN (list)`. Look rows up one key at a time.
- `bsqlite` has no correlated subqueries in `WHERE` and no `json_group_array`.
- `Shell.fd` and `std.sys.Unix` do nothing on Windows. Wake the window from another thread with `kit.wake`.
- `r#"..."#` strings don't interpolate, and a value the `html"..."` template can't place safely is left out without an error. In a script, wrap it in `html.json(value)`.
- A `priv` method can only be called in its own file, and elsewhere the call fails with a misleading "expected 0 arguments". A `priv` function works across the package.
- `blood pkg lock` after every change to a `package.blood`.
