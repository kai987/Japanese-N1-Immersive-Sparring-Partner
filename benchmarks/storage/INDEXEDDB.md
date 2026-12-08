# IndexedDB journal prototype — experiment only

## Question

The production localStorage journal passed the 10k browser stress and
20k/50k unbounded Node replay tests. In the quota probe Chromium accepted
28,719 of 50,000 synthetic rows; the next write raised QuotaExceededError.
The 50k no-quota Node save median was about 892 ms. Test whether
transactional asynchronous storage and revision-range reads address
the storage bottlenecks before proposing a migration.

## Prototype boundaries

Only benchmarks/storage/indexeddb-prototype.mjs and the Playwright lab
test import the experimental adapter. It is never loaded by App.tsx, the
production Worker, or the Pages release. The test routes its source
into fresh isolated browser contexts; the separate database is
n1-indexeddb-journal-lab-v1, with lab-* scopes only. No existing storage
keys or actual learner records are migrated, deleted, or changed.

- Store immutable legacy JSON bytes using unique (scope, mutation ID).
- A single readwrite transaction atomically validates exact retries and
  commits rows, a batch revision and total count. Conflicting duplicate
  IDs fail the entire batch, including earlier queued writes. Production
  legacy duplicate-ID semantics are not silently reinterpreted: migration
  would have to resolve those cases explicitly.
- Read head and journal rows together in a consistent readonly
  transaction. The compound revision index supports readSince without
  enumerating all old rows. No changes means an empty delta.
- BroadcastChannel delivers revision hints only after commit. An absent
  hint is not a lost mutation; a fresh read reconciles committed versions.
- Keep production clocks/ID ordering and actual mutation validation.
  Reconstruct the complete history with the existing production decoder
  and canonical replay. A range read is **not** a proof that applying a
  partial batch to the current projection is safe (especially attempts).
- No checkpoint, compaction, background sync, automatic migration, or
  production IndexedDB fallback is implemented. Transaction completion
  with strict durability is not a cross-browser guarantee of disk fsync.

## Reproducible validation

Run npm run test:e2e -- tests/indexeddb-prototype.spec.ts against the
built site with Playwright Chromium. No extra runtime dependency.
The current normal browser CI includes this spec. It tests 1k initial
operations, idempotent retry, real aborted transaction, conflict rollback,
two simultaneous writers, exact duplicate reading attempts, missed
notifications, reload, and scope isolation. Every reconstructed value
must equal an independently calculated expected value.

The scale test uses the same mixed fixture as the production stress
suite. Three fresh paired 10k contexts alternate storage order; 20k and
50k each run once to probe capacity. IndexedDB uses batches of at most
1,000 with strict transaction durability and reads back exact raw
payloads. localStorage writes exactly the same key/value rows until its
actual quota, then enumerates/reads the accepted prefix. Both storage
paths run on the same temporary origin and browser process. The report
records accepted row counts, seed and full-read time, committed append,
delta and unchanged revision read; localStorage append is reported only
when all requested rows fit. Partial-capacity results are **not** a
matched workload. Node independently decodes the actual returned
IndexedDB bytes and verifies all marks, dates and attempts. Tests do
not use machine-dependent timing thresholds. Numbers are storage-level
elapsed times, not whole-site save/paint latency, total disk use, memory
or real mobile-device quota. Only Chromium is tested at this stage.

## Production admission gates (not yet approved)

Design and verify a separately versioned migration protocol with
atomic import progress, exact-byte verification, legacy raw projection
preservation, pending operations and conflict quarantine. Preserve
backup import/export, quota/blocked/aborted transaction behavior,
multi-tab old/new version coordination and offline use. Validate
Safari/WebKit and Firefox, private browsing, interrupted upgrade and
recovery; no deletion of legacy keys until verified migration and an
explicit retention policy. Benchmark actual React UI and long reading
histories with a correctness-proven projection/checkpoint algorithm.
Do not switch the application merely because IndexedDB can store more
rows or because a delta transport benchmark is faster.
