# Running one shop in a Durable Object

From the repository root run `tools/build-edge.sh /path/to/edge.wasm`. Set
`BL` to the local Blood build wrapper and `BLOOD_WASM_LD` to the wasm linker
if their defaults differ. The Worker must receive a precompiled WebAssembly
module. The accounts Worker and the deployment stack stay unchanged here.

`edge_schema` returns ordered SQL scripts. Append migrations and keep existing
positions stable. The host applies missing scripts and records their versions
in one synchronous transaction. `edge_call` takes an authenticated actor and
one tagged call. Never expose either export or the transfer RPCs to clients.

The host commits before publishing through the existing hibernating socket
handlers. A refused command still has a receipt. Since workerd forbids SQL
savepoints, the first transaction is cancelled on undo. The retry runs the
surrounding transaction again, answering only the undone region from memory.
It checks the statement text, parameters, order and rollback boundary. This
depends on one deterministic savepoint in submit, with a fixed clock and no
randomness. Nested or divergent traces fail closed. A nested transaction
callback would need to re-enter the middle of Blood's synchronous decision
without a continuation in the SQL driver. A trap escapes the transaction,
rolls back the whole request and drops the instance.

## Switching one organization

1. Before rollout resolve the differences in the local report. In a separately
   approved Alchemy change, add a fresh SQLite object namespace and keep the
   old binding. Give only trusted internal handlers access to migration RPCs.
   Test the actual bundle, limits, alarms, reconnects and rollback on a disposable
   stage before enabling a shop.
2. Upgrade the old object first. Run its migrations, then construct `Source`
   with the organization and an uncached legacy partition digest callback.
   Route **all** old operations including alarm work through `serve`. Drain old
   sessions and force live clients to reconnect. Smoke-test fencing before
   enabling migration. Do not run legacy builds that ignore the fence.
3. Route the organization's first request to a new destination named by
   organization and generation. Construct `Copy` there. Acquire a fresh old
   stub in each invocation. Call `open(previous)` before supplying the result
   to `makeShopObject`, or drive `step` over bounded requests until ready.
   Each step writes its rows and progress together. Retry on interruption with
   the same object identities. Keep both databases. A count, organization or
   digest failure must keep the destination closed. Inspect legacy replica
   flags before rollout. Ignored or removed replicas currently block migration.
4. Confirm epoch, incarnation, floor, cursor, a known receipt and an active
   snapshot part. Check reconnect, backlog and billable rows. Increase the
   cohort only after the canary passes. Re-arm maintenance on the destination.
5. To revert, stop routing new requests, call destination `rollback(previous)`
   and wait for success before restoring old routing. Repeat on lost replies.
   Retirement precedes release and is permanent. Use a fresh destination
   generation on a later attempt. A new decision, including a rejection, or
   an import notification seals the destination in the same transaction.
   After that point keep serving the new database and repair forward. Never
   unfreeze the old copy manually. Registrations, leases and staged import
   parts created during a reversible window are local to that generation.
