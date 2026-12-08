# Compact mixed journal (PR #59)

The original four-store archive remains durable migration evidence. The
new semantic compact representation interns exact JSON attempt objects
by question and parent reference, keeping each original before sequence
(including repeated occurrences, order and metadata). A row retains its
store, immutable ID, clock, ordinary changes, addition list and exact
before reference. Unsupported operation metadata and ambiguous canonical
ordering are rejected, not silently discarded.

Compact replay retains the original v1 mixed semantics: ordinary
operations precede deferred histories, per-signature minimum multiplicity
across all observed before lists plus total additions, compared with
the immutable base count. Weighted prefix subtrees and signature-rank
coverage compute the minimum without expanding historical lists. Preserve
first canonical encounter order and the first group's last representative
(including distinct JSON field order with the same canonical signature).
Late rows rebuild only the affected store and affected question. Monotone
ordinary changes advance the previous ordinary state. Unchanged question
histories and fully unchanged projections retain identity. The reducer
still validates the complete resulting decoded state and recomputes a
changed question; this is not an O(1) answer append claim.

The isolated compact session stores a hash-linked immutable compact delta
and a generation-bound head in one strict transaction where supported.
Seed requires an unused scope. Input is detached before queuing. Every
delta is validated against the committed reader and prospective replay
before head CAS. Exact ID retries are idempotent; conflicting IDs and
stale new writes fail. Failure invalidates the speculative reader without
publishing uncommitted state. Refresh reads bounded commit windows pinned
to one head, verifies the chain, and applies only new commits to a warm
reader. Old immutable commits are rechecked on cold reopen, not every
warm refresh. No physical crash guarantee. Limits: 100,000 rows and
output attempts, 200,000 nodes; 32 MiB sealed commit, 16 MiB sealed base,
4 Mi UTF-16 window target (one indivisible commit may exceed it). No
source deletion, live activation, or fallback to an unverified projection.

Acceptance includes independent v1 parity on mixed histories, metadata,
branching/late clocks, delta corruption and ID conflicts, unchanged
history reuse, portable seed parity, three-engine durable seed and
append abort, exact retry, peer incremental catch-up and legacy source
preservation. Paired Node benchmark reports expanded and compact bytes,
packing/acceptance time, cold replay and unrelated-store update. These
are bounded fixtures, not a real device's 100k mixed-operation write
benchmark. Actual asynchronous application routing, durable mixed outbox,
old-writer reconciliation and lossless rollback remain later gates.
