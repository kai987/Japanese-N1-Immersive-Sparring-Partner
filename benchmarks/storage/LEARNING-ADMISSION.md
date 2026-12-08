# Learning storage admission: PR #51

## Decision and boundaries

The existing localStorage journals remain the only production authority.
The preceding answer-only prefix experiments demonstrate performance and
transaction properties, not a complete replacement for mixed learning data.
An unaware old page can still write; pending operations may exist in
memory; a point-in-time snapshot cannot prove writer quiescence. Automatic
activation, migration of real users, deleting legacy data, changing public
backup format, and mandatory WASM are explicitly out of scope.

## Production-compatible optimization

Ordinary reading attempts have two enumerable fields (answer and at).
The existing generic canonical signature uses a recursively sorted JSON
serializer. Specialize only the plain two-field representation and produce
the identical canonical JSON string, including null timestamps, escaping
and reversed property insertion order. Fall back to the existing serializer
for metadata, unexpected values, nonplain objects and custom serialization.
Use the specialized key in history merging and attempt multiplicity replay;
ordinary membership and generic storage changes are unchanged. No new
persistent keys, caches or storage format. Existing runtime and backup
tests remain mandatory. The storage performance job measures five alternating
paired samples for 10k and 100k exact signatures, with equality assertions.
This is a signature microbenchmark, not a measured end-to-end save speedup.

## Mixed production compatibility gates

Capture the four production stores and their raw journal names and bytes,
excluding unrelated storage keys. Two observations must match. Canonicalize
enumeration only after unique journal IDs and a strict clock/id ordering
are verified. Reject malformed, aliased, collation-ambiguous, unsupported
or context-dependent operations and invalid projections. Use the same
production decoders and canonical mixed replay, compare to read-only
SharedStorage reconstruction, and verify the existing four-store backup
roundtrip where its 2 MiB limit permits. Preserve raw legacy projections
and operation payloads. A successful result never grants activation.

The isolated IndexedDB staging DB writes four raw store bundles and a
SHA-256-bound head in one transaction into an empty scope. Validate before
writing. Reject occupied destinations, preserve the source, roll back on
abort, inspect exact stored bytes on reopen, and detect a later old-writer
change in a sampled audit. Concurrent staging and fresh-context portability
are tested. This is a verified snapshot archive, not a new live mixed
operation engine, not a cross-store source transaction, and not a
replacement for the existing prefix-compressed answer journal.

Node and three-engine tests cover vocabulary, grammar, repeated answers,
study dates, completed lessons, theme, live progress, malformed rows,
abort, old writer and concurrent destination contention. The normal
Chromium release gate additionally exercises actual application UI writes
for all four stores, including a repeated answer, stages the resulting
raw source and returns to the unchanged legacy UI.

## Admission result policy

Passing this PR establishes compatibility for the tested clean mixed
operation domain and preservation of the legacy authority. It does not
certify production cutover. Remaining blockers: mixed durable writer
protocol with immutable identities and pending recovery; fencing or
retiring older writers (including suspended tabs); complete real-device
large journal and portable backup validation; explicit activation/rollback
protocol preserving acknowledged writes; and measurement of a fully
integrated candidate. If any gate fails, leave the production storage
engine unchanged. A later cutover should be separately scoped and tested.
