# Mixed learning journal engine (PR #54)

An isolated four-store IndexedDB engine seeds the exact admitted legacy
projection and journal. Every operation keeps its original store, v1 ID,
clock, changes and raw bytes. Read validates the entire snapshot and
compares decoded state with production SharedStorage semantics. A generation
identifies the seeded journal; revisions identify committed atomic batches.

New edits require the observed revision and a transactional full-head CAS.
Same-ID identical retries are idempotent; a conflicting ID aborts the
entire batch. Seed only into an unused scope. Never write to localStorage.

A separate pending store in the SAME database persists mixed batches with
bounded capacity (8 entries / 8 MiB UTF-16 text units), scope/generation,
batch ID and SHA-256 of the exact serialized payload and identity. Stage
validates the prospective mixed replay. On recovery revalidate the
payload, supply the freshly observed revision, and retain original
operation IDs/clocks/before histories. Delivery appends every journal row,
updates the head and removes the matching pending entry in one transaction.
Abort preserves the pending batch and all previously accepted rows.
A missing pending entry is not an acknowledgement; read the journal or
retry the original operations to verify an ambiguous outcome.

Regression covers four stores, mixed answer/date operations, legacy parity,
seed and append abort, stale CAS across tabs, duplicate and conflicting IDs,
stage abort, exact batch restaging, reopen, intervening peer writes and
atomic cleanup. Production storage is still legacy-authoritative.
The candidate intentionally retains raw v1 histories and performs full
validation/replay, not a claim of compact-storage capacity or low latency.
No actual power-loss, eviction or real-device guarantee. PR #55 should
improve the production-safe compute path separately before any cutover.
