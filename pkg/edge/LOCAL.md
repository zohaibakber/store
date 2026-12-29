# Local authority comparison

**Keep TypeScript in production for now.** The successful two-line sale used
25 fewer written rows in Blood, but new snapshot boundaries differ. A rejected
sale cost more, and large reads took longer. The old object is still the only
one wired into the stack.

## What ran

Blood 0.0.26, optimized for size, produced 950,363 bytes (331,006 gzip -9).
One local workerd process on loopback hosted the real TypeScript authority
facade and the new Wasm adapter in distinct SQLite Durable Objects. Both
received the same deterministic UUID bytes. The comparison used the wire
harness's seeded generator with stock, sales, rejection after partial writes,
retry, receipt, registration, live horizon, maintenance, snapshot, import and
pull calls. It compared decoded bodies, error codes and messages, hashes,
digests and the commit broadcast arguments including raw group text.
The legacy manifest's internal object key was stripped as the Worker schema
does. The import status wrapper was decoded on both sides.

- 613 paired calls with 300 broadcasts matched, including 62 rejected sales,
  72 retries and 30 bounded pulls. Five more pairs covered a successful import.
  HTTP status mapping, real socket sends, alarm delivery and authentication
  were outside this RPC harness.
- Injecting a WebAssembly runtime exception after the commit insert left the
  instance absent and the shop empty. Retrying the command succeeded once.
- A 50,000-row source survived 255 forced workerd restarts, one after each
  acknowledged step. A small shop survived 33. Another 50,000-row copy
  rehashed all 29 downloaded parts successfully. Five seeded histories with
  epochs 11–15, distinct incarnations and floors 2–12 preserved pages,
  registrations and receipts, including receipts below the floor. Each took
  the next command once.
- Two TypeScript SQLite replicas ran the real sync engine over a local test
  transport. One lost the response to commit 2. Its outbox stayed pending
  with an uncertain outcome, then integrated by receipt. The other queued
  offline and submitted commit 3. Both finished at cursor 3 with the original
  epoch and incarnation, next client sequence 2 and no snapshot requests.
- A changed version failed digest verification. A deleted product failed
  counts. Repeated rollback restored old writes after freeze, during copying,
  after verification and after either corruption. After a decision it refused.

## Cost in a shop with 10,000 products

Times are loopback milliseconds including JSON, disk sync and scheduling on
a busy shared VM. Counts are SQL statements / cursor rows read / rows written.
They include indexes reported by workerd. Cold registration used ten fresh
object names per engine. Sale and one-commit pull used 100 requests each,
with p50 and p95 below. Large operations are single observations.

| Operation             | TypeScript ms |    Blood ms | TypeScript counts | Blood counts     |
| --------------------- | ------------: | ----------: | ----------------- | ---------------- |
| Cold registration p50 |          99.4 |        76.6 | 57 / 85 / 89      | 11 / 11 / 10     |
| Sale                  |   33.8 / 78.6 | 30.1 / 61.0 | 21 / 21 / 53      | 23 / 14 / 28     |
| Pull one, no digest   |    9.8 / 36.3 |  7.0 / 19.0 | 3 / 9 / 0         | 3 / 3 / 0        |
| Build snapshot        |           417 |       1,310 | 31 / 10,516 / 19  | 32 / 10,520 / 18 |
| Pull 101 with digest  |           185 |         348 | 20 / 21,819 / 0   | 14 / 21,221 / 1  |

In the separate seeded run a refused sale used 13 / 19 / 8 versus 25 / 20 / 14.
The extra statement on accepted commands adjusts the shared log's byte count
to the original page budget. A new destination's migration guard also reads
one checkpoint per call. The benchmark excludes migration overhead.

With a fresh process for each engine, workerd RSS after loading was 107.8 MiB
for TypeScript and 106.6 MiB for Blood, including the runtime and both bundles.
The increase over the idle harness was 2.6 and 6.6 MiB. Wasm linear memory
was 1.125 MiB then 7.125 MiB after snapshot and pull. Local Node compilation
took 32 ms and instantiation of a precompiled module took 0.11 ms median over
50 samples. RSS cannot establish per-isolate heap usage or compliance with
the hosted 128 MiB limit.

## Remaining differences and limits

- At 10,000 products, the original snapshot had six parts and Blood had seven.
  The shared snapshot builder estimates frame sizes, while TypeScript counts
  serialized bytes. New hashes and part numbers differ. Existing copied parts
  retain their original bytes. The full pull digest matched.
- The shared engine still budgets the newest group in a submit response before
  the edge corrects its stored size. A command near a page boundary needs
  separate coverage. Maintenance batch limits and invalid import semantics
  also differ in the shared implementations. The migration refuses legacy
  ignored or removed replica flags instead of silently changing their meaning.
- Restart tests interrupted between durable steps. They do not simulate a disk
  failure within SQLite commit, cross-region failure or platform eviction.
  Recheck production RPC size limits, CPU, billing, real hibernation, binding
  identity and routing in an approved staging deployment. No production
  credentials, resources or traffic were used.
