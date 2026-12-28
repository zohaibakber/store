# Where the port stands

As of 28 December 2026. `main` is untouched: merging there deploys production and publishes a desktop release, so keep this work on `blood`.

`blood test` passes all 61 tests, and `blood check` and `blood lint` are clean. The TypeScript app was never run beside this, so matching JSON and hashes rest on fixed vectors from its tests and on values computed separately in Python. Nothing here has been deployed or run as a server.

## Ported

- **`shop`**: records, stock, sales, purchasing, and the commands that change them.
- **`authority`**: registering replicas, deciding commands once, receipts, pulls, digests, snapshots, imports, and pruning old log entries.
- **`access`**: today's ES256 access tokens, signed and checked.
- **`account`**: registering, passwords, one-time codes, sessions, Google sign-in, renaming an organization, rate limits, and the HTTP routes for all of it.
- **`purchasing`**: the text of a purchase order and its WhatsApp link.

## What stays in TypeScript

The remote server: the sync Worker with its Durable Object, and the accounts Worker with D1. Blood 0.0.25 does not run on Workers. Its contracts in `packages/contracts` and `packages/auth` are what the device has to speak, and its data stays where it is.

So the server's half of `account` and `access` has no user, and neither do the parts of `authority` that only a shared server needs. A shop that was never signed in decides its own commands on the device, so `authority` keeps that part. Sort out which is which once the device packages show what they use.

## Left, in a sensible order

1. The device's side: its database (`replica`), talking to the server (`remote`), staff and PINs (`staff`), and the engine that joins them (`sync`).
2. Reads and commands for the screens (`inventory`), insights and analytics.
3. The desktop app: its design kit, receipts and printing, then the screens.
4. Bringing over what lives only on a device today: shops that never signed in, commands not yet sent, staff.

## Deploy before the new app ships

- **Google sign-in.** Blood's `ui` can't receive a `com.tabaaq.desktop:` link, so the app listens on `http://127.0.0.1:<port>/callback` for the answer. The accounts Worker allows that address from the `google-loopback-redirect` branch on.

## Decisions to make

- **The desktop window.** Blood's `ui` is at its best on macOS. On Linux it needs Vulkan and Clang 19, and Windows is experimental. No printing or automatic updates turned up in it. Keeping Electron avoids that and leaves the window in TypeScript.
- **Error reports.** There is no Sentry package. `otel` sends traces and logs instead.

## Worth knowing about Blood 0.0.25

- Statements in a transaction must run under `provide { sql.InTx(tx.id()) }`, or they wait for the transaction and fail `Busy`.
- `bsqlite` has no correlated subqueries in `WHERE` and no `json_group_array`.
- `r#"..."#` strings don't interpolate, and a value the `html"..."` template can't place safely is left out without an error. In a script, wrap it in `html.json(value)`.
- A `priv` method can only be called in its own file. A `priv` function works across the package.
- `blood pkg lock` after every change to a `package.blood`.
