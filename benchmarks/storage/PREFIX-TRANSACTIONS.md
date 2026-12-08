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
