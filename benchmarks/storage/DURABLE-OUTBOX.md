# Durable answer intent recovery (PR #52)

## Scope

The production localStorage authority and all four production store formats
remain unchanged. This opt-in answer-only lab adds a separate IndexedDB
outbox, exercised by the disposable rendered-view UI with durable=1.
It is not yet a mixed-operation writer or an activation protocol.

## Commit protocol

Capture the exact displayed ordered attempts, question, observed revision,
answer, clock and unique operation ID before entering the async queue.
Durable mode deliberately stores the explicit sequence, not a bare prefix
reference whose meaning might be lost after a restart. Validate the shape
and size, then seal a canonical versioned JSON record with SHA-256.
The outbox transaction admits a new immutable ID, or accepts an exact
same-ID retry; conflicting content is rejected. Bounds per lab scope:
8 pending entries, 8 MiB per payload, 16 MiB total payload bytes.
No network, source writes or production data changes.

Only after the staging transaction completes may the prefix journal be
appended. Reopen and validate the original pending record before delivery;
reject a journal revision behind the observed revision. Submit the same
operation ID and exact before history using the existing atomic prefix
append and conflict detection. Once the append is acknowledged, compare
the exact outbox record and delete it in a separate transaction. Never
delete on an append error or ambiguous acknowledgement. Concurrent exact
deliveries may race: one can find the item already missing, but no second
logical answer is created. Exact retry remains allowed when the journal
has reached its revision cap; genuinely new rows are still bounded.

A failed stage leaves the intent in memory and guarded by beforeunload.
Only a completed stage is restart-recoverable. An acknowledged journal
append followed by failed outbox cleanup is displayed as committed with
cleanup pending, not as an uncommitted answer. An unknown acknowledgement
retains the same ID for safe retry. Recovery is explicit in the lab UI:
list verified pending metadata, then choose the earliest ordered item;
do not silently replay other tabs' pending edits.

## Acceptance

Hosted Chromium, Firefox and WebKit tests cover actual button clicks,
stage abort, append abort, closing the page without unload handlers,
reopening in the same browser context, an intervening peer answer,
original clock/ID/before-history preservation, lost acknowledgement
deduplication, cleanup abort, concurrent same-ID delivery, conflicting
IDs, scope capacity, source revision regression and corrupted evidence.
Compare the reconstructed progress against the original canonical replay.
Preserve all earlier UI, backup, migration, performance and compiler gates.

## Limits

This is a two-database idempotent protocol, not a cross-database atomic
transaction. It assumes the same immutable journal and origin; a cleared,
replaced, evicted or corrupted database is not a supported recovery
scenario. A closed page in a retained browser context is not an OS crash,
power loss or physical durability test. Staging requests strict durability
where supported, with the existing compatibility fallback. Explicit
history capture, hashing, verification and repeated prefix lookups have
a cost for concentrated histories; no latency gain is claimed. Pending
records are not included in the existing production backup or prefix
archive. No automatic activation or deletion of production records.
