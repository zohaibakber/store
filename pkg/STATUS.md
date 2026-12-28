# Where the port stands

As of 28 December 2026. `main` is untouched: merging there deploys production and publishes a desktop release, so keep this work on `blood`.

`blood test` passes all 61 tests, and `blood check` and `blood lint` are clean. The TypeScript app was never run beside this, so matching JSON and hashes rest on fixed vectors from its tests and on values computed separately in Python. Nothing here has been deployed or run as a server.

## Ported

- **`shop`**: records, stock, sales, purchasing, and the commands that change them.
- **`authority`**: registering replicas, deciding commands once, receipts, pulls, digests, snapshots, imports, and pruning old log entries.
- **`access`**: today's ES256 access tokens, signed and checked.
- **`account`**: registering, passwords, one-time codes, sessions, Google sign-in, renaming an organization, rate limits, and the HTTP routes for all of it.
- **`purchasing`**: the text of a purchase order and its WhatsApp link.

## The remote server

The accounts Worker, with D1 and Google sign-in, stays in TypeScript, and Alchemy keeps deploying both Workers. Its contracts in `packages/auth` and `packages/contracts` are what the device has to speak.

The sync server's rules can run in Blood where its data is. Blood compiles to WebAssembly, a Durable Object can run that, and its SQLite answers synchronously, as `sql.Db` expects. On 28 December `shop` and `authority` ran unchanged in a local Durable Object: 757 KB (270 KB compressed), 303 sales and one refused halfway, all correct. The runtime refuses `SAVEPOINT`, so the host has to take back a refused command's writes itself. `edge` is being built from that, with a copy of each shop from the old object to a new one. Until it is proven and deployed, the TypeScript object serves.

The server's half of `account` and `access` has no user.

## Left, in a sensible order

1. The device's side: its database (`replica`), talking to the server (`remote`), staff and PINs (`staff`), and the engine that joins them (`sync`).
2. Reads and commands for the screens (`inventory`), insights and analytics.
3. The desktop app: its design kit, receipts and printing, then the screens.
4. Bringing over what lives only on a device today: shops that never signed in, commands not yet sent, staff.

## Deploy before the new app ships

- **Google sign-in.** Blood's `ui` can't receive a `com.tabaaq.desktop:` link, so the app listens on `http://127.0.0.1:<port>/callback` for the answer. The accounts Worker allows that address from the `google-loopback-redirect` branch on.
- **Live updates.** Blood's WebSocket client can offer one subprotocol, and today's app offers two, the second carrying the token. The API Worker also takes the token from an `Authorization` header from the `live-authorization-header` branch on.

## Decisions to make

- **The desktop window.** Blood's `ui` is at its best on macOS. On Linux it needs Vulkan and Clang 19, and Windows is experimental. No printing or automatic updates turned up in it. Keeping Electron avoids that and leaves the window in TypeScript.
- **Error reports.** There is no Sentry package. `otel` sends traces and logs instead.

## Worth knowing about Blood 0.0.25

- Statements in a transaction must run under `provide { sql.InTx(tx.id()) }`, or they wait for the transaction and fail `Busy`.
- `bsqlite` has no correlated subqueries in `WHERE` and no `json_group_array`.
- `r#"..."#` strings don't interpolate, and a value the `html"..."` template can't place safely is left out without an error. In a script, wrap it in `html.json(value)`.
- A `priv` method can only be called in its own file. A `priv` function works across the package.
- `blood pkg lock` after every change to a `package.blood`.
