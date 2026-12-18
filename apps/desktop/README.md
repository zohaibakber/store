# Desktop app

The Electron app for Tabaaq. This workspace owns the Effect UI renderer in
`src`, the host contract in `src/host`, the renderer's replica clients in
`src/inventory`, the main process and preload script in `electron`, the
replica and analytics workers, the updater, their tests, and packaging.

The renderer uses hash history. Live inventory reads the local replica: a
main-owned Node worker on `@effect/sql-sqlite-node` over `node:sqlite`, with
no native addon to rebuild at packaging time.

The renderer talks to the main process over Effect RPC on MessagePorts, not
over named IPC channels. Preload exposes one thing, `window.shellPort`, whose
`connect()` asks main for a shell port (`src/host/shell-port-channels.ts`
names the request and reply). Main answers only the trusted main frame, once
per document (`electron/shell-port.ts`), and serves `ShellRpcs` on that port
(`electron/shell-server.ts`, handlers in `electron/shell-handlers.ts`). The
`ShellRpcs` group in `src/host/shell-rpcs.ts` is the whole contract: auth,
sign-in, organization changes, opening and closing workspaces, backup,
restore, publish, printing and sharing, updates, and the workspace state
stream. The renderer's `ShellClient` (`src/platform/ShellClient.ts`) is the
typed client over it. To add a shell command, add an `Rpc` to `ShellRpcs` and
its handler in `electron/shell-handlers.ts`.

Main also forwards the replica workers' ports to the renderer
(`electron/renderer-ports.ts`, received in `src/inventory/replica-ports.ts`).
Over them the renderer calls `InventoryReads` (named bounded reads),
`InventoryStore` (domain commands, commit and health streams) and
`InventoryInsights`, all defined in `@store/contracts/replica`. Command state
never crosses a process boundary as SQL, and the renderer cannot name a file
path or a table. Sales and catalog edits are the same two sync commands
(`issueInvoice`, `catalogWrite`): they commit locally, show as pending rows,
and settle when the authority's decision arrives through the pull.

Sentry reports errors only, and only from release builds, which bake in the
DSN from `infra/deployment.ts`. Each
process uses the SDK made for it. The main process runs `@sentry/electron/main`.
The renderer runs `@sentry/electron/renderer` and hands its events to the main
process through `@sentry/electron/preload`, so the renderer CSP allows no Sentry
origin. The replica and analytics workers are Effect RPC servers, so they take
`@sentry/effect`: its layer registers an Effect `ErrorReporter`, and every
failed RPC is reported at the RPC boundary. `electron/sentry-options.ts` gives
all of them the same DSN, release, and environment. `@sentry/effect` and
`@sentry/react` stay on the Sentry version `@sentry/electron` is built on, so
each process has one Sentry core.

## Development

From the repository root:

```sh
vp run dev
```

`vp run` starts the server and desktop workspace in parallel. The desktop workspace's plain
`vp dev` command serves the renderer on `127.0.0.1:5174`, builds main and
preload, launches Electron, and reloads the relevant process when its source
changes. Env files in this directory apply to the desktop dev server and build.

To run only the desktop workspace against an already-running backend:

```sh
vp run @store/desktop#dev
```

## Build

```sh
vp run build:desktop
```

The renderer is built into `dist`, main, preload, and the
workers into `dist-electron`, and electron-builder packages both.

## Releases

Every push to `main` deploys production and then publishes a desktop release
through electron-builder to GitHub Releases. Installed apps update from the
`latest` feed.
