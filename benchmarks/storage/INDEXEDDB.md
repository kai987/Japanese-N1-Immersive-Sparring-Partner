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


## Verified incremental computation results (PR #39)

Run 47997820078 passed the full suite and both cross-browser checkpoint
tests passed on run 47997820126. At 50,000 rows, five alternating paired
Node samples measured predecoded full replay versus incremental
advance+render: mark 55.63/5.65 ms, attempt 56.31/5.56 ms, date
55.32/5.68 ms. The checkpoint was 421,995 serialized bytes versus
7,590,143 raw journal JSON bytes (both exclude external DB overhead).
Initial build 191.29 ms, checksum seal 2.68 ms, open 8.79 ms, late
rebuild 133.45 ms. These are isolated compute results, not a real UI
or a production storage migration.

## Legacy authority and one-way shadow coordination

An unmodified already-open legacy page cannot be fenced by an IndexedDB
revision, BroadcastChannel or Web Lock that it never consults. This
experiment does not introduce a migration activation flag. Keep the
legacy source authoritative, and stage a one-way shadow in the separate
n1-indexeddb-shadow-lab-v1 database. New writes still go only to the
legacy source in the lab. Each plan binds a double-captured source to
the prior verified shadow head. Commit rechecks the live source before
writing and compares the previous head in the same transaction as new
row inserts and the new head. An aborted or stale commit leaves the
last shadow intact. Existing journal bytes must match exactly; deletion,
rewrite, malformed envelopes and mismatched/duplicate IDs require
recovery review rather than silently dropping data. Key enumeration
order can change: preserve the exact observed order in the head and
compare old rows by name/raw, not by an assumed prefix ordering.
Legacy projection changes are copied as exact raw bytes too. A new
projection would invalidate a checkpoint bound to the prior base.

The new transaction writes only newly discovered journal rows plus
the updated head (projection, observed order, count, revision, SHA-256).
Source scans and full shadow verification still read all relevant bytes;
this is not an O(delta) end-to-end migration or normal application
save-path benchmark. The post-commit comparison and audit report only
whether a sampled source matched the snapshot, not perpetual
synchronization. The source can advance immediately afterward.

The optional lab Web Locks wrapper serializes cooperating legacy
writers with shadow sync; unavailable locks fail closed. Real
two-tab tests explicitly show an unmodified writer bypassing the
held lock, rejection of a stale plan, and subsequent catch-up. Do
not use the lock as proof that every old tab is upgraded. No API
switches the authority to IndexedDB, acknowledges dual writes,
removes legacy data, or changes normal app behavior. The three-engine
suite checks concurrent catch-up CAS, abort/reopen, projection-only
data preservation, late operations via production SharedStorage,
conflicts and append-only reconciliation. Production admission still
requires an explicit writer compatibility protocol and rollback
policy, semantic validation for every record store, automatic
checkpoint recovery integration and end-to-end UI/device trials.


## Automatic recovery and isolated learning UI (PR #41)

The previous coordination PR #40 passed Chromium and both independent
engines (7 Firefox + 7 WebKit tests). The tests proved a legacy writer
can bypass a cooperative lock; no production cutover is allowed.

The lab session joins the immutable journal adapter, checkpoint
advance/recovery and an independent DOM learning UI. No code is
imported by the deployed React app or copied into its release. The
Playwright route serves a short exact allowlist of lab modules plus
the original pure TypeScript libraries with erasable types stripped.
The session opens a validated persisted checkpoint and reads its
committed tail, or rebuilds automatically from a complete immutable
journal when it is missing, incompatible, corrupt or late. A cold
build is compared with the production SharedStorage read-only
recovery path. Unsupported but valid operations stay on full
recovery; invalid/rejected records require review. This is only a
clean daily-progress base, not an import of actual learner state.
Checkpoint checksums and IDB immutability retain their previous
trust limits.

Every write is queued and confirmed only after the actual journal
transaction commits. A failed append retains the identical raw ID
and payload for retry and a best-effort pending beforeunload guard.
The displayed state remains the last committed view, not an
unconfirmed optimistic success. A failed derived-cache write never
undoes an acknowledged journal operation; a failed read after a
successful commit is reported separately. Broadcast hints trigger
revision reconciliation, and focus/visibility provide recovery from
missed hints. The queue is per session, not a cross-store cutover lock.

Functional test: seed 1k, reopen from checkpoint, abort a real append
while offline, retry exact payload, verify peer commit, abort a
checkpoint write, reopen with late operation, corrupt the derived
cache, and automatically recover an unsupported whole-map operation.
All original log bytes remain durable; localStorage stays untouched.
Three-engine tests cover the functional session. Chromium adds
observational 10k/50k DOM UI benchmarks: seed once, compare cold and
checkpoint-open, then five mark/answer/date actions each, measuring
handler to committed paint (two rAFs), session/transaction time and
peer visibility (including Playwright polling). Exact complete state
and single-row reads are checked. This is not the full React N1
application, a real-device benchmark or proof of cross-store
migration safety. No time threshold gates or production changes.


## Concentrated answer history prefix archive (PR #42)

PR #41 passed the full build, Chromium and Firefox/WebKit functional
tests. The independent 50k DOM UI five-sample medians were 84.0 ms
mark, 78.1 ms answer and 54.8 ms date click-to-paint; peer observations
175.1, 163.6 and 149.4 ms respectively. Cold open 3553.0 ms and
checkpoint open 171.0 ms are single observations. This is not the
production React UI. Production localStorage remains unchanged.

Each v1 attempt mutation repeats the exact preceding answer list.
For N sequential answers to one question, the total number of stored
before entries is N(N-1)/2, excluding additions. Dropping before or
simply counting new additions would change existing recovery and
concurrent duplicate semantics. The isolated prefix archive stores
immutable history nodes (parent reference + exact answer/time value)
and replaces the repeated before list with a local integer reference.
Ref 0 is empty. Distinct stale, branching and reordered lists remain
distinct; identical values at different depths preserve multiplicity.
The direct-reference append path requires the exact observed view
reference. Its returned extension is not a proof of the merged view
after concurrency or late arrivals; recapture the actual view then.

This is a semantic roundtrip for clean v1 mutations, not exact raw
JSON byte recovery: unknown attempt metadata fails closed, and old raw
source bytes must remain untouched. Bounds cover rows, nodes, depth,
expanded row and serialized bytes. Every node's parent must already
exist; all row references and reconstructed v1 shape are validated.
Expansion is lazy per row, not a new incremental replay algorithm.
Retaining all expanded histories still has quadratic cost. The codec
does not detect a valid-but-wrong reference or authenticate the archive.
Production requires atomic persisted node/row commits, archive integrity
binding, exact observed-view identity, checkpoint-aware reading, safe
recovery/rollback and compatibility work. Do not put this format into
normal localStorage or switch any actual user record.

Node tests cover 60 deterministic histories x 60 operations, complete
v1 semantic equality and canonical replay, stale/concurrent views,
duplicate IDs/answers, malformed metadata, bounds, and sampled 5k
reopen plus a complete smaller replay. Run npm run bench:storage:attempts
for 100/1k/5k/10k sequential answers to a single question. The old size
is exact sum of v1 JSON row bytes using element lengths and delimiters
(checked against direct serialization for the small case and sampled
large rows). The new size includes the entire compact JSON archive
and its node table; no compression or database overhead is assumed.
Report direct-reference construction, serialization, validation/open
and sampled row expansion separately. No actual browser save or full
replay performance claim. The existing optional performance job keeps
the JSON report; no new production dependency, migration or release gate.


### Migration enumeration regression

PR #42 exposed a WebKit migration verification failure after reload:
the old comparison reported a changed legacy source before the
incomplete-staging check. The new diagnostic asserts exact key/value
sets after reload separately from order. The frozen staged rows and
fingerprint still preserve the original observed order. A reordered
live observation is equivalent only if projection and every key/raw
byte match, all row IDs match their keys, all clocks are distinct safe
integers, and row/change envelopes are valid. This restricted domain
has an unambiguous canonical replay order. Equal-clock, alias/duplicate,
malformed or changed-byte histories still require exact evidence order
or recovery review. Added an explicit cross-engine reorder regression;
no release gate is skipped and no actual legacy data is modified.


### Shadow observation ordering regression (PR #43)

Chromium run 48004275030 failed only the live-source equality
assertion after a competing shadow commit; the reported differences
were reordered identical key/raw rows. Keep the exact frozen
snapshot and checksum, but use the shared live equivalence proof
for shadow source checks, unchanged detection and audit. Extend
the proof from distinct clocks to strict total canonical
(clock, localeCompare ID) ordering. Distinct IDs with equal clocks
are safe only if the same comparator used by production has no tie;
collation-equivalent IDs, malformed envelopes and aliases remain
strict-order evidence. Verify exact key/raw sets and reconstructed
state independently in the shadow regression. No source bytes or
durable authority are changed. All release gates remain.
