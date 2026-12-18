<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Imports

Import `defineConfig` from `vite-plus` in `vite.config.ts`. Import test APIs from `vite-plus/test`, for example `import { describe, expect, it } from 'vite-plus/test'`, not from `vitest`. A single `vite-plus` install provides them.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

## Tests

Write tests freely to reproduce or verify a change, then delete them. Only
commit a test when it is absolutely required, such as guarding a sync-engine
invariant that nothing else covers. Don't add a test file per fix.

## Typography

These rules apply to all UI work in `apps/desktop`. The tokens live in
`apps/desktop/src/styles.css` (Tailwind v4 `@theme` block).

Conventions, not hard clamps: `@theme` sets the font family, but nothing blocks
other weights or sizes. Follow the rules anyway.

- **Font.** Inter (`"Inter Variable"`, loaded via `@fontsource-variable/inter`).
  Geist Mono (`"Geist Mono Variable"`, loaded via
  `@fontsource-variable/geist-mono`) is for code only.
- **Weights.** Regular (400) and medium (500) only. Medium is the maximum.
  Avoid `font-semibold` and `font-bold`. Nothing prevents them, so a few uses
  have crept in; don't add more.
- **Font sizes.** 12px and 14px are the base sizes (body text is 14px, small
  text is 12px). The scale is 12 / 14 / 16 / 18 / 24. Use Tailwind utilities:
  `text-xs` (12), `text-sm` (14, body default), `text-base` (16), `text-lg`
  (18), `text-2xl` (24). Avoid `text-xl` and `text-3xl`+ and don't introduce
  new sizes.
- **Icons.** Hugeicons data from `@hugeicons/core-free-icons`, drawn with the
  `Icon` view function in `apps/desktop/src/components/Icon.ts`.

## Effect

Before writing, reviewing or refactoring code that imports `effect` or `@effect/*`,
read `.agents/skills/effect/SKILL.md` and the references it points to for the
change. Existing code that differs from the skill is not a pattern to copy.

Before calling an Effect change done, ask of every piece you wrote: **is there a
better way to do this in Effect?** Check the skill's module map and the installed
`effect` package (`node_modules/effect/dist/*.d.ts`, `ai-docs`) for a module or
combinator that already does it, such as `Effect.timeoutOrElse` instead of
`timeoutOption` plus a check, `Effect.fn` instead of an unnamed wrapper, or
`FiberSet`/`Stream.callback` instead of a hand-written runner. Switch to it, or
keep your version only when you can name why the alternative does not fit, and
say so in the PR.

## Shared engineering skills

`.agents/skills/` (linked from `.claude/skills/`) also holds Daniel van der Merwe's
engineering skills, copied from `danieljvdm/skills` at commit `1363803`:
`library-first`, `simplify`, `testing`, `debugging`, `feedback-loops`,
`measure-performance`, `o11y`, `cloudflare`, `alchemy`, `design-ui`, `animate`,
`pull-requests`, `project-setup`, `show-me`, `orchestrate`, `dan-mode` and
`effect-development`. Their `effect` skill is installed as `effect-development`
so it does not shadow this repo's own `effect` skill; for Effect code this repo's
`effect` skill and its profile win where the two differ. `dan-mode` and
`simplify` run only when invoked by name.

These skills say that temporary Cloudflare stacks are "pre-authorized". That is
Dan's standing permission, not this project's: ask before creating, deploying to
or destroying any Cloudflare resource. This file's rules (for example the Tests
section above) win over the skills.

## Sync engine boundaries

- Replicas hard-delete. A `delete` change removes the row; client schemas carry
  no `deletedAt`.
- The shared entrypoints of `packages/sync` (`@store/sync` and
  `@store/sync/sql-client`) must stay native-free.
  `packages/sync/test/sql-client-boundary.test.ts` enforces it, because the
  renderer reaches `@store/sync` only through `@store/client-db`; SQLite belongs
  in `@store/sync/sqlite`. No browser replica exists.
- Command state never crosses process boundaries as SQL or query IR. The
  renderer reaches the replica only through `InventoryReads` (named bounded
  reads), `InventoryStore` (domain commands, commit and health streams),
  and `InventoryInsights`, all Effect RPC over MessagePorts. Preload exposes
  only the shell-port handshake; every other shell command, including open,
  close, backup, restore, publish and the workspace state stream, is a typed `ShellRpcs`
  call over a MessagePort that main serves only to the trusted main frame, once
  per document. Adding a read means adding a named member, not a
  parameter.
- The pull digest is requested on the cadence policy only, when the replica
  believes it is caught up and the verification interval has elapsed.

## UI components

The desktop renderer is Effect UI, which ships inside `effect` since 4.2
(`effect/ui`, `effect/ui/html`, `effect/ui/kit`), so it moves with the
`effect` version in the `pnpm-workspace.yaml` catalog. `@effect/ui-devtools`
is a separate package; keep it on the same version as `effect`.

Before writing or reviewing renderer code, read
`node_modules/effect/AGENTS.md` and the examples under
`node_modules/effect/ai-docs/src/90_ui` that the change touches. The app follows its
"Organizing an Effect UI app" layout (`02_composition/70_project-structure.ts`): `main.ts` is the entry and provides platform Layers only, `routes.ts` holds
`AppRoute`, `App.ts` is the root, and `domain/`, `queries/`, `components/`,
feature folders and `pages/` sit beside them.

- Each `InventoryReads` or `InventoryInsights` member is one `Query.Service` in
  `queries/`. Each write is a `Command.Service` in the file of the component
  that runs it, with `invalidates` naming `Query.Tag`s from `domain/`.
- A Model holds what the user did, never a copy of fetched data.
- `src/ui/` holds the styled kit: `effect/ui/kit` headless components
  with the app's Tailwind classes. Style through the kit's parts and data
  attributes; don't rebuild keyboard, focus or ARIA handling that the kit owns.
- When Effect UI lacks something, fix it upstream in Effect-TS/effect rather than
  working around it in the app.

## Cursor Cloud instructions

Toolchain (pnpm `11.27.1` + Node.js 24 + the Vite+ `vp` CLI) is installed in the VM and on
`PATH` in login shells. The startup update script runs `vp install` and fetches
the Electron binary. From the repo root: `vp install`, `vp check`, `vp run -r check`,
and `vp test`. `vp check` type-checks every package against its own tsconfig and
`vp test` runs every package's tests, so packages carry no per-package `check` or
`test` scripts. The only package `check` is `@store/db`'s Drizzle schema and
migration-bundle check. Run one package's tests with `vp test packages/sync`.

- **Electron binary.** If installation leaves `apps/desktop/node_modules/electron`
  without its `dist/` binary, or `vp dev` for the desktop errors that Electron
  is missing, run `node apps/desktop/node_modules/electron/install.js`.
- **Desktop app.** `vp run dev` from the repo root starts the API/auth workers
  and `apps/desktop` in parallel. Its `vp dev` command serves the renderer
  on `:5174`, builds main/preload, and launches Electron. Unpackaged/dev keeps an
  escape hatch: `ELECTRON_DISABLE_SANDBOX=1` (the SUID `chrome-sandbox` helper
  can't run) and `DISPLAY=:1` in the headless VM. Production packages flip
  Electron Fuses in electron-builder's `afterPack` hook and keep
  `sandbox: true`. `ERROR:dbus/...` lines in the log are harmless. Package with
  `vp run --filter @store/desktop build` (or `release`). Do not set
  `nodeLinker: hoisted` — that duplicates React across packages.
- **Backend.** `apps/server` runs via
  `pnpm exec alchemy dev --stage dev --env-file .env.dev` on port `:8787`. Alchemy
  stores state remotely and binds real dev-stage D1 and the `OrgAuthority` Durable
  Object.
  There is no local emulation. It fails fast without `CLOUDFLARE_API_TOKEN` /
  `CLOUDFLARE_ACCOUNT_ID`, and needs a `.env.dev` with
  `GOOGLE_OAUTH_CLIENT_SECRET`. Hostnames and the Google client ID live in
  `infra/deployment.ts`. Alchemy generates the JWT key pair and the
  ephemeral-record secret per stage. Local dev returns OTP codes in the
  response. Do not commit env files or env templates.
- **Auth gating.** The desktop renderer is gated behind
  sign-in/sign-up, which call the backend API. End-to-end auth UI (sign up,
  create organization, sync) needs the backend running with the credentials
  above. D1 is auth. Inventory commands commit in the organization's `OrgAuthority`
  Durable Object (SQLite storage) through `/api/sync/*`.
  Inventory can be driven from the local replica without the backend after the
  first sync.
