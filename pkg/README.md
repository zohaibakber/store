# The store in Blood

These packages are replacing the TypeScript in `apps/` and `packages/`, one part at a time. A TypeScript part stays until nothing uses it.

```sh
blood test     # the inner loop
blood check
blood lint
```

Install the compiler that `workspace.blood` pins from [Blood's releases](https://github.com/anomalyco/blood/releases). It needs Clang 16 or later.

| Package | Replaces |
|---|---|
| [`shop`](shop) | `contracts/src/{store,catalog}`, `sync/src/local-authority`, the rules in `sync/src/replica/projection.ts`, `db/src/shared` |
| [`authority`](authority) | `apps/server/src/authority`, `apps/server/src/inventory`, `db/src/authority` |
| [`access`](access) | `packages/auth/src/{jwt,model}.ts` |
| [`account`](account) | `apps/auth`, `packages/auth`, `db/src/auth` |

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
