# Atomic prefix history transactions — isolated experiment

This experiment implements the persistent-node concept from the compact
attempt archive in a separate IndexedDB database, n1-attempt-prefix-tx-lab-v1.
No production code imports it; no localStorage writes, user migration,
activation, deletion or format change. The test route is served only
inside disposable Playwright contexts.

## Protocol

- Immutable node identity: (scope, numeric reference). Unique transition
  index: (scope, question, parent reference, exact answer/time signature).
  A repeated equal answer can share an extension node, but operation IDs
  remain unique and both committed answers count during v1 replay.
- A caller supplies either the exact ordered observed history or a
  previously returned scoped view token. The returned extension is NOT
  necessarily the merged view. Recapture the actual merged displayed
  history after concurrency; tokens cannot be reused across questions.
- One readwrite transaction covers node interning, answer rows and head
  revision/count/node count. Batch limits are 1,000; node/row/depth
  limits are 100,000. Exact ID retry is idempotent; conflicting IDs or
  aborted writes roll back all new rows/nodes/head.
- Read new nodes and new rows together under one readonly transaction,
  with committed revision indexes. Client reader checks continuity,
  ancestry, identity, scope, question, revision and exact references
  before accepting. Original v1 operations can be expanded lazily.
  It retains nodes and IDs, not quadratic repeated before arrays.
- Existing incremental-checkpoint code receives bounded expanded tails.
  Derived cache save uses head revision/count/node count CAS, never
  mutates journal rows. A failed checkpoint write leaves old cache.
  Checksum and schema verification use the existing checkpoint reader.
- The reader assumes immutable, trusted committed DB rows; it is not
  proof against same-origin tampering or a valid but wrong observed
  reference. Future integration must bind UI view identity. Full cold
  replay of long concentrated histories is NOT yet linear: expansion
  is capped; direct compact replay is a separate prerequisite.

## Test gates

Three browser engines run atomic rollback/conflicting ID/retry,
cross-question and invalid token, concurrent identical answers sharing
one node, actual merged-view recapture, corrupt transport rejection,
checkpoint CAS and rollback, reload and canonical v1 parity. The
Chromium observational case persists 5,000 sequential answers in ten
500-row transactions, reloads, reads all compact nodes/rows, checks
the exact final sequence and sampled histories, compares a bounded
400-row complete replay and reads one real committed tail. It reports
raw JSON transport byte size and exact old-format JSON row-byte
accounting, seed/read/accept/append/delta time. This is not actual
disk-space usage, a browser UI performance claim or a full 5k expanded
replay. No timing-based release threshold. The specialized workflow
includes the functional test; ordinary browser CI also runs the scale
test. Do not activate this separate format until direct replay,
backup/restore, actual-view binding and compatibility are proven.


## Direct compact full replay

PR #43 now includes the next direct-replay experiment to avoid requiring
a separate branch before its full acceptance. The reader retains exact
validated immutable rows as well as nodes. Direct replay never uses
arbitrary caller-supplied rows or materializes the repeated before lists.
It is restricted to the answer-only lab's clean base and unique committed
rows. Sort by the production clock/ID comparator, fail closed on an
ambiguous tie. Preserve the initial map and original final decoder.

For each question and answer/time signature, v1's target multiplicity is
max(base count, minimum count across every before list + additions).
Assign each beforeRef an endpoint weight. A reverse reference scan
computes subtree weights. During iterative DFS maintain each signature's
rank on the current ancestor path. Sum subtree weights for kth-occurrence
nodes: their subtrees are disjoint for that signature/rank, and their sum
equals the number of observed histories containing at least k copies.
The largest k with coverage equal to that question's row count is its
minimum. Empty before lists are included in the denominator. This
preserves non-prefix multiset intersections, repeated and stale views,
late rows, and per-question isolation. Visit each previously unseen path
node at most once in canonical row order to preserve first encounter
ordering for equal timestamps. Final stable sort matches v1. Work is
O(nodes + rows + output) apart from row/output sorting; memory is
O(nodes + rows + output). No recursion or quadratic history expansion.
This is a full direct rebuild, not yet a compact incremental checkpoint.
Only bounded tails use the older expansion API. Output cap is 100k
attempts; unsupported base metadata or ambiguous canonical order fails
closed. The lab still assumes immutable committed DB data and has no
production migration or automatic recovery/activation.

Run npm run bench:storage:prefix-replay. Five warmed paired samples at
100/500/1k compare direct replay against expansion+original replay.
5k/10k/50k direct-only cases compare complete independently generated
sequential histories and report exact path work counts, not fabricated
baseline timing for huge expansions. Validation/accept time is separate.
Deterministic tests cover 3,600 branching operations with independent
v1 inputs, non-common-prefix minima, base duplicates, late operations,
collation ties, corrupted deltas and 10k concentrated duplicate and
unique signatures. Real Chromium 5k persistence test additionally
measures five full direct restores on the retrieved compact rows and
checks complete state after a committed tail. Timings are Node compute
after DB transport, not full production React UI or measured heap.


## Compact incremental checkpoint (next isolated experiment)

The new answer-only checkpoint consumes validated, revision-indexed prefix
rows without expanding historic before arrays. A reader still validates
the complete compact journal at cold reopen. It maintains an append-only
revision order separately from canonical replay, checks that a saved
checkpoint's revision/count/nodeCount identify a complete committed
revision, and rejects late or collation-ambiguous rows instead of changing
canonical encounter order. Nodes allocated by the lab have monotonically
nondecreasing commit revisions; the reader now checks this invariant.

For each question, retain the minimum multiplicity of each signature over
all observed before histories, total additions, first canonical encounter
order and latest answer. Minimum counts can only decrease. A newly seen
signature has zero minimum if any older operation exists. When all minima
are zero, no historic count scan is needed. Remember the prefix nodes
encountered in before histories and their endpoints. For first-encounter
order, walk a new path only until a previously seen ancestor, then visit
new nodes root-to-leaf. To verify positive minima, stop if all minima
have been observed or a previous before endpoint is an ancestor: every
prior endpoint covers the current minima. Otherwise lower the minima to
the exact counts in the new path. The work budget limits difficult branch
intersections to two million node visits per advance; use full direct
replay on rejection, never silently omit rows. Failed advances leave the
old checkpoint unchanged. There is no worst-case O(delta) guarantee.

The derived cache is sealed with a bounded SHA-256 payload including
scope, exact legacy base, version, revision/count/nodeCount, boundary,
signature summaries and reference sets. Open validates metadata,
checksum, reference ranges, totals and output budget. Existing real IDB
checkpoint CAS checks the same committed head and abort preserves the
previous cache. This remains a cache in one trusted immutable lab DB,
not proof against same-origin malicious modification or another DB with
identical identifiers. No production data migration, compaction or
deletion. Full compact rebuild remains available even when a large
checkpoint exceeds the existing 4 MiB cache envelope budget.

Unit gates: independent v1 comparison over 3,600 branching operations,
non-prefix multiset minima, positive-minimum endpoint shortcuts, stale
branches, late row rejection/rebuild, base/scope/checksum/head mismatch,
10k unique-answer tail, fresh reader recovery and original checkpoint
immutability. Real browser tests exercise saved compact checkpoint,
CAS, transaction abort and reopen in Chromium/Firefox/WebKit. The
existing 5k IDB experiment also checks one compact advance against full
direct replay. The existing Node benchmark adds five paired full
rebuild vs advance+render trials at 1k/10k/50k, separating clone/advance,
output rendering and seal size/time. A one-row sequential tail should
visit one new before node and zero minimum-count nodes; this is an
algorithmic counter, not a latency result. Snapshot cloning, complete
output rendering, sealing and cold validation still scale with history.
No actual UI or real-device performance claim; full CI is required.


## Rendered-view session and disposable learning UI

PR #44's five paired Node runs exposed a real trade-off: for 1k, 10k
and 50k sequential answer rows, full direct replay median was 1.69,
15.90 and 105.99 ms, while cloned incremental checkpoint plus complete
render was 2.68, 24.46 and 148.34 ms. The 50k cache also exceeded the
4 MiB seal budget. Do not default the interactive experiment to a
slower path solely because its node-visit counters are smaller.

This answer-only session defaults to validated direct compact replay
on a changed committed head; a genuinely unchanged accepted head
retains the last projection. Transport still uses revision deltas.
Cold reopen reads and validates all compact rows. No cache deletion,
source mutation, production React import or localStorage migration.
This is a test-only DOM integration of the real progress decoder and
persistent prefix adapter, not activation of the production learning UI.

A rendered question card receives a frozen, opaque session-owned
view identity with scope, question, revision/count/nodeCount, displayed
answer and attempt count. The private associated ordered history is
the exact history used for that committed projection. An answer button
closes over that identity. Submit captures its original private view
synchronously, before the async queue; an already queued refresh may
advance the UI, but may not silently rewrite the captured before list.
A stale tab can intentionally submit the view it still displays; a
detached handler whose view was superseded locally cannot authorize
another edit. Forged identities and cross-question substitutions are
not accepted. Only a verified receipt token whose expanded sequence
exactly equals the merged projection can replace an explicit history.
A shared extension after concurrent identical answers is NOT the
merged view; recapture it explicitly. Verification still scans the
history, so do not claim constant-time UI work.

Writes keep the exact captured history/token, operation ID, clock
and answer through abort/ambiguous acknowledgement retries. A durable
acknowledged answer followed by a read failure clears pending retry
state and requires refresh, not a new answer. Peer messages carry only
scope hints; the receiving tab verifies actual committed data. Missed
messages are recoverable via explicit refresh or reload. Pending
uncommitted input remains in memory with a best-effort unload guard;
this is not a crash-proof outbox or cross-reload pending recovery.

Browser gates: actual buttons, two tabs with missed hints and a refresh
queued before click, same-timestamp duplicates, shared token rejection,
exact merged-view recapture, detached event rejection, independent
question histories, reopen, offline transaction abort, intervening
peer write, exact retry, lost-ack deduplication, and post-commit read
failure. Compare bounded histories to independent v1 canonical replay.
The Chromium-only 5k concentrated fixture reports cold reopen and
actual click-to-paint samples for one explicit capture and five token
writes. Different sequential writes are not a paired speedup benchmark;
measurements include lab DOM and Playwright/browser effects, not the
production React application. No timing-based release gate. Production
integration still requires mixed operations, storage-version cutover,
backup/restore and old-writer coordination validation.


## Lossless portable prefix backup and atomic empty-scope restore

This experiment archives the answer-only lab's committed head, nodes and
rows, not a rendered progress snapshot or a derived checkpoint. The source
is read in one readonly transaction; primary-key enumeration also catches
hidden rows outside the revision range. Preserve original IDs, clocks,
answer/time signatures, multiplicity, before/after references and commit
revision groups. Version 1 binds the lab's fixed initialProgress v2 base.
The archive codec checks exact shapes, scope, integer/size limits, parent
ordering, revision continuity, unique transitions, batch sizes and node
reachability within each allocating transaction, then recomputes direct
replay. Canonically ordered records are sealed as a UTF-8 JSON payload
using SHA-256. A checksum detects accidental damage, not authenticity.
Unknown versions and unsupported bases fail closed. Limits: 100k rows and
100k nodes, 48 MiB payload and 64 MiB envelope. These are validation
ceilings, not a measured 100k capacity guarantee.

Validate the complete archive before opening the destination transaction.
Restore only to an empty lab scope; rewrite only the scope fields. Check
head, all primary-key nodes/rows and derived checkpoint occupancy inside
the same readwrite transaction that adds every node, row and head. Never
overwrite, merge, delete or clear a scope. Abort rolls back all writes;
concurrent restore/append cannot pass the empty check simultaneously.
Restoring into an empty scope deliberately reserves that scope even when
the archive has no rows. Exact IDs and tokens retain their meaning inside
the relocated scope; a subsequent identical operation retry is idempotent.
The source remains untouched. A portable archive can recover to a fresh
browser context under the original scope or a new scope.

Unit gates cover exact node/row roundtrip and independent v1 parity,
canonical archive ordering, checksum and recomputed-checksum structural
corruption, unsupported format/base, duplicate transition, orphan node,
missing revision, ambiguous collation, empty backup and 10k concentrated
history. Real three-browser gates cover abort and restart, occupied scope,
hidden row, concurrent restore, same-ID retry/conflict, subsequent editing,
cross-context portability and exact data equivalence. One 5k Chromium
case observes archive bytes, export, validation and atomic restore time,
with exact replay parity after reload. No timing release thresholds.

The archive is a consistent point-in-time snapshot; it does not include
later writes, pending in-memory intents, existing production localStorage
stores or derived caches. No production import, activation, migration,
file-download UI or destructive replacement. SHA-256 does not authorize
untrusted data, and preserving clocks/IDs is not a guarantee of identical
locale-sensitive ordering across unrelated OS/browser locales. Production
mixed-operation backup, bounded memory at 100k, crash-proof pending
recovery and old-writer cutover remain separate admission gates.


## Guarded warm projection and capacity/memory measurements

The previous checkpoint clone+render benchmark was slower than full
direct replay. This experiment keeps the exact direct replay as the
fallback and adds a narrowly proven in-memory answer-only warm path.
For the fixed empty base, a question with at least one empty before
history has zero minimum multiplicity for every signature forever.
A single canonically newer operation may append one attempt only if its
sort timestamp is later than the previous final timestamp, or its exact
signature equals the final signature. A newly introduced question must
have an empty before history. The previous immutable projection shares
old attempt objects; only the affected question's array and the two
outer answer maps are copied. Late operations, positive minima, distinct
equal-time signatures, earlier timestamps, multi-row deltas and
uncertain cases reconstruct with full direct replay. The cache is not
persisted. An unchanged accepted head reuses its projection. The warm
path still copies an O(question-history-length) array and does not claim
constant-time update. Frozen previous projections cannot be changed by
later writes. The session still captures exact rendered views and
preserves the original retry and acknowledgement rules.

Exact receipt-token verification now compares validated ancestry in
reverse directly to the displayed ordered attempts, eliminating the
expanded clone. The backup codec avoids duplicate deep copies on
synchronous serialization and private decoded snapshots, and counts
exact UTF-8 bytes (including replacement for lone surrogates) without
allocating a full envelope-sized buffer. Payload hashing still needs
the payload bytes. Restore re-scopes its privately owned parsed records
in place. The public snapshot validator still returns a defensive copy;
all prior structural, checksum, cap, atomicity and collision checks
remain mandatory. The archive format has not changed.

New gates: 3,600 independent v1 operation comparisons across branching
histories, equal timestamps, late clocks and multiple questions;
immutability, exact token matching, positive-minimum and batch
fallback, 100k final row and overflow rejection, Unicode byte-budget
and asynchronous archive ownership checks. Existing three-browser UI
and recovery gates remain. The real Chromium concentrated UI case
increases from 5k to 10k and verifies that the guarded warm path is
actually used.

The CI performance job now runs prefix-capacity-bench.mjs. At 50k,
75k and 100k rows, independent child processes compare direct and
adaptive paths on identical deterministic inputs, one warm-up and five
tail measurements per mode, with exact expected history verification.
Projection and token verification are timed separately. A third child
per size verifies full archive encode/decode roundtrip and reports
bytes and time. GC-normalized memory samples and process-wide peak RSS
are reported with raw samples in the artifact. Peak RSS includes
fixture, runtime, assertions and all phases; it is not an isolated
algorithm allocation peak or real browser heap. Independent processes
are not strictly alternating paired timings. No measured speedup or
capacity claim before CI. Actual 50k–100k IndexedDB transactions and
large browser restores remain to be measured separately, rather than
inflating the existing ordinary browser CI indiscriminately. No
production import, storage activation, migration or data deletion.


## Low-device and WebKit cold-read / lifecycle experiment

The 100k Node benchmark in PR #47 measured 324.58 ms versus 3.26 ms
median for the original direct projection plus expanded receipt check
versus the guarded warm path plus allocation-free check. Process-wide
peak RSS was 749960 versus 384016 KiB. These measurements are not UI
latency or physical device memory. Cold validation and replay still
took approximately 361 and 278 ms respectively in the adaptive child;
the 100k JSON archive was 41900333 bytes.

Cold answer-only sessions now pin a committed head, read windows of
complete revision groups, validate each with a separate staged reader,
and yield between windows outside completed IDB transactions. A
window first counts the node and row records, shrinking the revision
range if necessary. The default target is 2048 combined records, not
a byte limit. An oversized single revision must remain intact and is
explicitly counted. The final staged revision/count/nodeCount must
match the pinned head before installing the reader or publishing any
projection. A concurrent append cannot change the immutable prefix;
its newer revisions are handled by the existing subsequent refresh.
This is a consistent pinned prefix under the trusted append-only lab
assumption, not a single multi-window transaction or arbitrary
same-origin mutation defense. The cold reader still retains every
validated record and final replay is synchronous; record-budget
windows are not a bound on total retained heap, maximum task duration,
or all warm deltas. No claim that cold startup is faster overall.

A recent accepted after-reference per question is reconstructed during
cold validation. The UI may use it (or the local receipt) only after
comparing exact ancestry to the actual merged displayed history.
If neither candidate matches, explicitly capture the observed history
as before. This avoids thousands of redundant transition lookups after
a sequential-history reload; it never treats a shared extension from
concurrent identical answers as the merged view. It is a bounded
candidate search, not a general persistent history index.

Only visible visibilitychange events trigger ordinary refresh hints.
Persisted pagehide no longer closes the lab session; persisted pageshow
requests an authoritative refresh. Paint observation is bounded and
reports whether animation-frame observation actually completed; a
hidden or throttled tab need not wait indefinitely for rAF. Synthetic
PageTransitionEvent tests verify the handlers, not real BFCache admission.

Browser gates exercise a pinned prefix across a peer append, exact
whole-prefix replay parity, wrong pinned head rejection, oversized
single revision retention, first cold receipt validation and synthetic
persisted-page recovery. The existing stale-view, offline retry,
lost-acknowledgement and archive tests remain. The large UI test now
runs 10k records in Chromium with 4x CDP CPU throttling after seeding,
and 5k in hosted WebKit (not the actual Safari app or an iPhone).
Record page count, largest window, max validation slice, cold reopen,
and six verified-token submit samples with paint-observation flags.
These are observational, not a controlled before/after latency claim.
No production activation, migration, deletion, or real-device claim.


## Rust/WASM numeric replay comparison

This experiment is independent of the Pages application and keeps all
current storage, backup and warm adaptive paths unchanged. Full direct
replay is the remaining cold-recovery compute candidate. Port only the
answer-only, fixed-empty-base multiset counting kernel; no Rust port
of IndexedDB, string/locale ordering, validation, backup serialization
or production React state. The host first validates the exact snapshot
with PrefixReader, sorts rows with the existing clock/id comparator,
rejects collation ties, interns signatures separately per question and
packs parent/key/row-reference arrays as u32 words. Rust computes
subtree endpoint weights, first encounter order, addition multiplicities
and rank coverage in bounded flat arrays. Coverage has at most one slot
per node. Traversal is iterative, not recursive. JS restores exact
signature values and stable timestamp ordering with the existing
progress decoder. The trusted in-process ABI allocates disjoint buffers
and frees them after each invocation; do not expose arbitrary pointer
entry points to untrusted callers. The numeric kernel is not a substitute
for the original structural and scope validation.

Compare three complete compute paths: existing direct TypeScript,
matched flat-array JS numeric kernel, and Rust/WASM numeric kernel.
The matched JS control is essential: any gain due to numeric interning
and flat data layout alone is not a Rust speedup. For each mode, one
warm-up plus five rotating-order measurements on identical concentrated
10k, 50k, 100k unique histories and 100k repeated-signature history in
Node. Include JS pack/sort/intern, WASM allocations and input copy,
kernel, result copy and materialization in the numeric total. Measure
accept/validation separately and compile/instantiate once separately.
Report packed/output bytes and observed linear memory allocation; this
is not peak browser or process heap. Do not extrapolate full cold
startup or backup latency from a compute-only comparison.

Native Rust unit tests, malformed numeric input rejection and subsequent
successful invocation, 3,600 independent bounded v1 operations with
branching/stale views, equal-time duplicates, non-prefix minima,
multiple questions, late clocks and collation rejection. Compare exact
progress arrays, numeric output words and direct-replay counters.
The dedicated workflow compiles using pinned rustc 1.85.1 with no third
party Rust dependencies, then runs the same experiment in Node and
hosted Chromium, Firefox and WebKit (720 branching operations and
two 10k histories per browser). Raw reports and compiled module are
retained in CI artifacts. The WASM module is not included in Pages,
and no compiler or binary is required by normal application builds.
CI is correctness-gated, not timing-gated. A production admission
decision requires measured total-path benefits, real integration and
fallback/worker/device validation; do not adopt WASM merely because
its inner kernel is faster.
