# The store in Blood

These packages are replacing the TypeScript in `apps/` and `packages/`, one part at a time. A TypeScript part stays until nothing uses it.

```sh
blood test     # the inner loop
blood check
blood lint
```

`workspace.blood` pins Blood 0.0.26, which needs Clang 16 or later. To install it on macOS or Linux:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh --version 0.0.26
export PATH="$HOME/.blood/bin:$PATH"
```

[STATUS.md](STATUS.md) says what is ported and what is left.

| Package                    | Replaces                                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [`shop`](shop)             | `contracts/src/{store,catalog}`, `sync/src/local-authority`, the rules in `sync/src/replica/projection.ts`, `db/src/shared` |
| [`authority`](authority)   | `apps/server/src/authority` apart from its live sockets, `db/src/authority`                                                 |
| [`access`](access)         | `packages/auth/src/{jwt,model}.ts`                                                                                          |
| [`account`](account)       | `apps/auth`, `packages/auth` apart from its client, `db/src/auth`                                                           |
| [`purchasing`](purchasing) | `services/src/purchasing`                                                                                                   |
| [`insights`](insights)     | `services/src/insights`                                                                                                     |
| [`analytics`](analytics)   | `client-db/src/analytics`: reading the shop for `insights`, and when to work it out again                                   |
| [`staff`](staff)           | `client-db/src/staff`, `contracts/src/staff.ts`                                                                             |
| [`replica`](replica)       | `packages/sync/src/replica`                                                                                                 |
| [`sync`](sync)             | the engine in `packages/sync/src`, and publishing a local shop                                                              |
| [`adopt`](adopt)           | nothing: it brings a shop over from the TypeScript app's files, once                                                        |
| [`inventory`](inventory)   | `client-db/src/{reads,store}`: every read and command the screens use                                                       |
| [`remote`](remote)         | the desktop's session and sync HTTP, `sync/src/live-socket.ts`                                                              |
| [`receipt`](receipt)       | `services/src/receipts`, and printing them                                                                                  |
| [`platform`](platform)     | what Electron did for printing, dialogs, links and folders                                                                  |
| [`backup`](backup)         | the desktop's backup and restore                                                                                            |
| [`update`](update)         | `apps/desktop/electron/updater.ts`; `tools/package` replaces `electron-builder`                                             |
| [`kit`](kit)               | `apps/desktop/src/ui`, its theme and the shared components                                                                  |
| [`desktop`](desktop)       | `apps/desktop`: so far its window, sign-in, staff, lock screen and settings                                                 |

## What differs from the TypeScript

- A command is decided and written in one pass. SQLite answers inside the transaction, so nothing is loaded ahead or staged in memory, and a refusal rolls the savepoint back.
- One database holds one shop, so `organization_id` is a column and not part of any key.
- The JSON is the same: devices running the TypeScript app can read and send it.
- A sale that takes from one batch twice reports that batch once, as the sale left it.
- A delete's change always carries the record stamped by the command that removed it.
- A quantity below one, or a fraction or a negative number anywhere, fails to decode. It never reaches a rule.
- A commit's changes are kept as one JSON text, the way devices receive them.
- Access tokens are the same ES256 tokens, so each side accepts the other's. Password and refresh-token hashes match too.
- Accounts keep times in milliseconds, and each kind of short-lived secret has a table of its own.
- One-time codes exist only in development, as in the TypeScript, where no email was ever sent. The limit on how many are sent comes back with the first email.
