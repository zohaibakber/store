# Where the port stands

As of 28 December 2026. `main` is untouched: merging there deploys production and publishes a desktop release, so keep this work on `blood`.

`blood test` passes all 61 tests, and `blood check` and `blood lint` are clean. The TypeScript app was never run beside this, so matching JSON and hashes rest on fixed vectors from its tests and on values computed separately in Python. Nothing here has been deployed or run as a server.

## Ported

- **`shop`**: records, stock, sales, purchasing, and the commands that change them.
- **`authority`**: registering replicas, deciding commands once, receipts, pulls, digests, snapshots, imports, and pruning old log entries.
- **`access`**: today's ES256 access tokens, signed and checked.
- **`account`**: registering, passwords, one-time codes, sessions, Google sign-in, renaming an organization, rate limits, and the HTTP routes for all of it.

## Half done

- **`account` can't be started yet.** `App` answers requests in tests, but there is no `main` that reads the keys, opens the database, serves it and calls `prune` on a timer. A password check or a call to Google holds up the thread that runs it, so serve it from workers.
- **`authority` has no HTTP routes.** Every call exists as a function that expects to run in the caller's transaction (see `sent` in `authority/fixture_tests.blood`).

## Left, in a sensible order

1. The sync server: the routes in `packages/contracts/src/sync/api.ts`, `/api/health` and the session route, the statuses in `apps/server/src/http/sync-errors.ts`, one SQLite file per shop, and `maintain` on a timer.
2. The live socket in `apps/server/src/authority/live-sockets.ts`. `http.Exchange` can upgrade a connection, and `http` encodes and decodes WebSocket frames.
3. A `main` for the server and one for accounts.
4. Insights and analytics, in `apps/`, `packages/db/src/analytics` and the services that fill them. Not read yet.
5. The device's side: the replica engine in `packages/sync`, its database, and the accounts client in `packages/auth/src/client.ts`.
6. The desktop app.
7. Moving today's data across. Accounts keep times in seconds today and in milliseconds here, and the tables have new names.

## Decisions to make

- **Where the server runs.** Blood 0.0.25 has no packages for Durable Objects or D1. A Linux server with one SQLite file per shop fits this code, and means looking after a machine, its backups and HTTPS. Staying on Cloudflare keeps the TypeScript server.
- **The desktop window.** Blood's `ui` is at its best on macOS. On Linux it needs Vulkan and Clang 19, and Windows is experimental. No printing or automatic updates turned up in it. Keeping Electron avoids that and leaves the window in TypeScript.
- **Error reports.** There is no Sentry package. `otel` sends traces and logs instead.

## Worth knowing about Blood 0.0.25

- Statements in a transaction must run under `provide { sql.InTx(tx.id()) }`, or they wait for the transaction and fail `Busy`.
- `bsqlite` has no correlated subqueries in `WHERE` and no `json_group_array`.
- `r#"..."#` strings don't interpolate, and a value the `html"..."` template can't place safely is left out without an error. In a script, wrap it in `html.json(value)`.
- A `priv` method can only be called in its own file. A `priv` function works across the package.
- `blood pkg lock` after every change to a `package.blood`.
