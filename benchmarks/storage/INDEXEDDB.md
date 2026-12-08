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


## Cross-browser and migration staging experiment

Chromium acceptance on run 47991744973: 10k rows median IndexedDB seed
1371.6 ms versus localStorage 107.5 ms; full read 170.4 versus 27.5 ms;
IndexedDB single strict-transaction append 1.5 ms, one-row delta 1.0 ms,
unchanged revision read 0.4 ms. At 50k, IndexedDB accepted all 50,000,
localStorage 28,719; IndexedDB full read 1210.8 ms, delta 3.9 ms. The
50k full-read workloads are not matched. This supports investigating
incremental transport, not replacing the production store yet.

The lab compatibility workflow runs Firefox and Playwright WebKit on
relevant pull-request changes or manual dispatch, with a minimal loopback
server. It does not deploy or install extra engines in routine content
sync. Chromium retains the normal browser suite. Run locally with
N1_IDB_BROWSER=firefox npm run test:idb:lab (install the browser first).
WebKit on Linux is not a physical iOS device or branded Safari.
The adapter tries strict transaction durability, falling back only for
unsupported options; no guarantee of physical fsync. Real blocked upgrade,
versionchange closure, old-version failure and byte survival are checked.

A separate migration lab captures the raw legacy progress projection
and ordered journal key/value strings twice, fingerprints them, and
copies batches plus the durable cursor in one transaction. Interrupted
batches roll back; restart with the exact frozen snapshot resumes the
cursor. Concurrent staging writers serialize on the manifest. Before
marking a snapshot verified, compare all staged rows and the current
legacy source exactly. Source changes require a fresh stage; no source
keys are deleted or written by the migration module. Malformed and
duplicate-ID bytes are kept as evidence, not activated. The valid
fixture's final projection is independently replayed through production
SharedStorage.

The verified state means only that a particular snapshot's bytes were
copied. Double scans are not a lock against old tabs, and a write after
verification is still possible. Production activation requires explicit
old/new-version writer coordination, semantic conflict/recovery review,
verified final catch-up, rollback policy and real-browser/device testing.
No such activation, legacy deletion, checkpoint, or migration of actual
learner records occurs in this PR.


## Incremental compute and durable checkpoint lab

Only a clean daily-progress base and known scalar vocabulary/grammar/
answer edits, study-date membership and append-attempt operations use
the fast path. It preserves the unmaterialized ordinary projection and
per-question signature aggregates (minimum prior multiplicity, number
of before lists containing the signature, total additions, first
encounter order). This implements the existing full replay's deferred
attempt merge, including ties and repeated identical answers. It never
uses a decoded projection with synthetic legacy attempts as its next
ordinary base. A late operation, ambiguous clock/ID ordering, unsupported
path/change or missing revision rejects incremental advancement.
Rebuild from the complete immutable journal if supported; otherwise use
the original full recovery path. No automatic activation of unvalidated
legacy data, no checkpoint for completed/theme/live stores yet.

The experimental adapter's unique scope/ID key and immutable raw bytes
guarantee no duplicate across committed revision deltas. The computation
does not keep all historical IDs; it must not accept arbitrary deltas
from other sources. A checkpoint seals version, scope, exact base,
revision/count, ordering boundary, ordinary state and summaries using
SHA-256, with a 4 MiB serialized budget and a bounded render count.
Checksum detects accidental payload corruption, not malicious same-origin
writes or independently tampered journal bytes. A full audit remains
necessary before production admission. The lab DB checkpoint store is
available in newly created disposable v1 lab databases only. Saves use
a transaction and head revision/count compare-and-set; stale or aborted
saves leave the previous checkpoint. An older valid checkpoint can read
the committed tail. Invalid checksum/schema/base triggers full rebuild.
Original journals are never deleted. No production code imports this lab.

Run npm run bench:storage:checkpoint for five alternating paired
measurements at 10k and 50k, for a mark, an answer attempt, and a date
update. Full reference receives predecoded operations; candidate
advances a cloned checkpoint and materializes the state. Every
measurement checks complete equality. Also report checkpoint size,
initial build/seal/open and late full rebuild time; this is isolated
Node compute, not end-to-end IndexedDB/React latency. The existing
performance job retains the report. Node tests compare every step of
2,400 deterministic operations, large histories, sealed reload,
unsupported inputs and corrupt checkpoints. The browser lab tests
actual checkpoint transaction rollback, stale head rejection, reload,
tail, late rebuild and corrupt cache recovery in Chromium, Firefox
and WebKit. No live cutover or user migration is authorized.
