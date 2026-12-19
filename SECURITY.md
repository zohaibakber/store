# Security Boundaries

This document describes the trust boundaries, principals, capabilities, and enforcement mechanisms across Store (`apps/desktop`, `apps/server`, `apps/auth`, `packages/sync`, `packages/client-db`, and `packages/auth`).

## Principals & Trust Boundaries

| Principal                                                                           | Trust Level                                                            | Capabilities                                                                                                                                                                          | Owning Files                                                                                                                                                   |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop Renderer** (`apps/desktop/src`)                                           | Untrusted UI process (Chromium sandbox)                                | Renders Effect UI, invokes typed `ShellRpcs`, `InventoryReads`, `InventoryStore`, and `InventoryInsights` over MessagePorts. No Node.js, SQLite, filesystem, or token-storage access. | `apps/desktop/electron/preload.ts`, `apps/desktop/src/platform/ShellClient.ts`, `apps/desktop/src/inventory/replica-ports.ts`                                  |
| **Electron Main Process** (`apps/desktop/electron`)                                 | Trusted local host                                                     | Owns OS encryption (`safeStorage`), private `0o600` files, window lifecycle, renderer lockdown, OAuth protocol handoff, worker supervision, and MessagePort minting.                  | `apps/desktop/electron/main-program.ts`, `apps/desktop/electron/auth.ts`, `apps/desktop/electron/shell-port.ts`                                                |
| **Local Worker Processes** (`replica-worker`, `replica-reader`, `analytics-worker`) | Isolated local workers                                                 | Own local SQLite replica and analytics projections; serve only named Effect RPC handlers over bridged MessagePorts.                                                                   | `apps/desktop/electron/replica-worker.ts`, `apps/desktop/electron/replica-reader.ts`, `apps/desktop/electron/analytics-worker.ts`, `packages/client-db/src/**` |
| **Auth Worker** (`apps/auth`)                                                       | Trusted identity authority (Cloudflare Worker + D1)                    | Issues short-lived signed JWT access tokens and rotating refresh tokens; manages OAuth, OTP, memberships, and session family revocation.                                              | `apps/auth/infra.ts`, `apps/auth/src/session-ops.ts`, `apps/auth/src/refresh-rotation.ts`, `apps/auth/src/google.ts`                                           |
| **Sync / API Authority** (`apps/server`)                                            | Trusted organization authority (Cloudflare Worker + `OrgAuthority` DO) | Verifies bearer JWTs, enforces organization scope and body-size caps, and commits authoritative inventory mutations inside per-organization Durable Object SQLite storage.            | `apps/server/src/auth/organization.ts`, `apps/server/src/auth/access-tokens.ts`, `apps/server/src/routes/sync.ts`                                              |

## Process & Data-Access Boundaries

- **No SQL or query IR across process boundaries.** The renderer never receives SQL strings, ORM handles, or database connections. Every read is a named, bounded RPC member on `InventoryReads` or `InventoryInsights`, and every mutation is a domain command on `InventoryStore`.
- **Native-free shared sync entrypoints.** `@store/sync` and `@store/sync/sql-client` remain native-free (`packages/sync/test/sql-client-boundary.test.ts`); SQLite bindings live exclusively in `@store/sync/sqlite` and worker processes.
- **Per-organization authority isolation.** Every `/api/sync/*` request passes through `OrganizationAuth` (`apps/server/src/auth/organization.ts`), deriving `CurrentOrganization` (`organizationId`, `userId`, `role`) from the verified JWT before routing to the organization's `OrgAuthority` Durable Object (`apps/server/src/routes/sync.ts`). Request bodies are bounded by `MAX_SUBMIT_BODY_BYTES` and `MAX_IMPORT_PART_BYTES`.
- **Replicas hard-delete.** Client schemas carry no `deletedAt` tombstone column; a `delete` change removes the local row.

## Electron Preload, Lockdown & Fuses

- **Sandboxed `BrowserWindow` defaults** (`apps/desktop/electron/main-program.ts`): `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `enableWebSQL: false`, `devTools: !config.packaged`.
- **Renderer lockdown & CSP** (`apps/desktop/electron/renderer-lockdown.ts`, `apps/desktop/electron/content-security-policy.ts`, `apps/desktop/electron/renderer-navigation.ts`):
  - Injects a strict `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`; production `script-src` allows only `'self'`).
  - Denies all Chromium permission requests and checks (`setPermissionRequestHandler` / `setPermissionCheckHandler`).
  - Prevents `<webview>` attachment (`will-attach-webview`), blocks `window.open` (`setWindowOpenHandler -> deny`), and restricts navigation (`will-navigate`) to allowed renderer origins.
- **Minimal preload bundle** (`apps/desktop/electron/preload.ts`, verified by `apps/desktop/scripts/verify-preload-bundle.mjs`):
  - Imports only `electron` (plus Sentry preload hooks when bundled); dynamic `import()`, dynamic `require()`, and Node built-ins are rejected at verification time.
  - Exposes only `window.shellPort.connect()` (sending `shell:port-request`) and forwards `shell:port` and `replica:ports` MessagePorts.
- **Packaged Electron Fuses & ASAR verification** (`apps/desktop/scripts/verify-after-pack.cjs`):
  - Flips production fuses in `afterPack`: `RunAsNode: false`, `EnableCookieEncryption: true`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`, `GrantFileProtocolExtraPrivileges: false`.
  - Fails packaging if `app.asar` exceeds the size ceiling, contains `.env*` files, native `.node` addons, WASM SQLite/OPFS artifacts, or server/ORM markers in renderer bundles.

## MessagePort Main-Frame Trust

- **Once-per-document shell port handshake** (`apps/desktop/electron/shell-port.ts`, `apps/desktop/electron/ipc-sender.ts`):
  - `shell:port-request` is accepted only when `senderFrame` is non-null, non-detached, matches an allowed origin, matches `contents.mainFrame.frameToken`, belongs to the active `mainWindowContentsId`, and has not already been granted a port for the current main-frame document generation.
  - Cross-document main-frame navigation (`did-start-navigation`), `destroyed`, and `render-process-gone` immediately release the served port and advance the document generation.
- **Scoped replica & analytics ports** (`apps/desktop/electron/renderer-ports.ts`, `apps/desktop/electron/port-pump.ts`):
  - Main bridges worker `MessageChannel` pairs into renderer `MessagePortMain` transfers tagged with `workspaceToken` and monotonic `generation` counters.

## Authentication, OAuth, Refresh Rotation & Revocation

- **Custom protocol OAuth callback** (`packages/auth/src/security.ts`, `apps/desktop/electron/oauth-callback.ts`, `apps/desktop/electron/auth.ts`): desktop OAuth redirects are restricted to the `com.tabaaq.desktop://auth/callback` scheme and validated against the active sign-in flow before exchanging the authorization code.
- **Asymmetric access tokens** (`packages/auth/src/jwt.ts`, `apps/auth/infra.ts`, `apps/server/src/auth/access-tokens.ts`): `apps/auth` signs short-lived JWTs (`iss: "tabaaq-auth"`, `aud: "tabaaq-api"`, 1-hour TTL) using `AUTH_JWT_PRIVATE_KEY` (`Config.Redacted`); `apps/server` verifies signatures with the public key (`AUTH_JWT_PUBLIC_KEY`).
- **Rotating refresh tokens & reuse revocation** (`apps/auth/src/refresh-rotation.ts`, `apps/auth/src/session-ops.ts`, `apps/auth/src/repository.ts`):
  - Refresh tokens consist of `<sessionId>.<secret>` where only the hash of the secret is stored in D1.
  - Each refresh rotates the session record with a 30-day TTL (`REFRESH_TTL_MS`). Re-presenting a revoked token within the 90-second replay grace window (`REUSE_WINDOW_MS`, up to `REPLAY_HOPS = 4`) resolves to its live successor; presenting it after the window triggers `RefreshReuseDetected` and revokes the entire `familyId`.
  - Sign-out revokes the entire session family.
- **Encrypted local session storage** (`apps/desktop/electron/auth.ts`, `apps/desktop/electron/private-files.ts`):
  - Authenticated session tokens are encrypted via Electron `safeStorage.encryptStringAsync` (refusing persistence on Linux when `safeStorage.getSelectedStorageBackend()` falls back to `"basic_text"`).
  - Persisted files are written atomically to a unique temp file created with mode `0o600`, `fsync`ed, and renamed into place.

## Sensitive Data & PII Scrubbing

- **Crash & telemetry scrubbing** (`apps/desktop/electron/sentry-options.ts`, `apps/desktop/electron/sentry.ts`, `apps/desktop/electron/sentry-worker.ts`):
  - `beforeSend` strips `extra` and replaces exception messages with a safe `failureLabel` so catalog rows, SQL text, and tokens never leave the device.
  - `beforeBreadcrumb` drops all `console` breadcrumbs, and `tracePropagationTargets` is pinned to `[]`.
- **Redacted secrets in configuration** (`apps/auth/infra.ts`, `tools/oxlint/anti-slop/rules/prefer-redacted-config.ts`):
  - Secrets (`AUTH_JWT_PRIVATE_KEY`, `AUTH_EPHEMERAL_SECRET`, `GOOGLE_OAUTH_CLIENT_SECRET`, etc.) are read with `Config.Redacted` and carried as `Redacted.Redacted<string>` so accidental logging or error formatting does not leak raw credentials.
- **No committed secrets**: `.env*` files and secret templates are never committed; `verify-after-pack.cjs` rejects packaged builds containing `.env` files.

## Reporting a Vulnerability

Do not open public GitHub issues for security vulnerabilities. Report suspected security issues privately to the repository maintainers via GitHub Security Advisories or direct maintainer contact, including reproduction steps, affected component/file paths, and impact.
