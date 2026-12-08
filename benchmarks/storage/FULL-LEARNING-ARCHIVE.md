# Complete learning archive and migration candidate (PR #58)

The old decoded 2 MiB version-1 import/export format remains supported.
The history page adds a portable evidence archive with four store keys,
the exact observed raw projection strings and raw journal names/payloads
in their within-store enumeration order, plus this tab's still-pending
operation payloads. Capture is synchronous, read-only and double-observed.
Unrelated localStorage keys and other tabs' in-memory work are excluded.
If storage access fails, the full archive fails explicitly; the existing
emergency decoded export remains available. No truncation.

The distinct n1-learning-full-archive v1 envelope seals a JSON payload
with SHA-256. Raw evidence (including corrupt JSON) is preserved without
repair. Bounds: 100,000 journal rows, 1,024 pending rows, 32 Mi UTF-16
code units, 64 MiB UTF-8 payload and 96 MiB UTF-8 archive. A large input
may still exceed an encoding budget because of escaping. Checksum
detects accidental corruption, not hostile tampering/authenticity.

Admission validates the clean durable source against production replay,
rejects unsupported/ambiguous/invalid evidence, and merges exact pending
IDs into the detached candidate; exact duplicate bytes deduplicate,
conflicting IDs block. Read-only admission does not observe imported
clocks in the live SharedStorage mutation clock. Existing v1 import
capacity is reported but does not limit this separate full format.

The user explicitly chooses a verified file and stages it in the
dedicated n1-learning-migration-candidate-v1 database. Head, immutable
rows and original archive evidence are committed together in a strict
transaction where supported. Only an empty candidate is accepted.
Reopen verifies original checksum, generation and exact source parity.
Original archive may be downloaded again; a separate explicit
confirmation clears ONLY the independent candidate. No production
journal deletion, storage authority flag or automatic write cutover.

Acceptance: Node tests cover raw order, four stores, pending quota
failure, duplicate answer multiplicity, exact-ID conflict, malformed
evidence, checksum/version, source change, >2 MiB decoded history,
and isolation of the live clock. Existing three-engine compatibility
lab tests candidate abort, reopen, occupied destination and cleanup.
Production Chromium UI tests actual file download/upload and restored
archive byte equality. All previous CI gates remain mandatory.

A verified file is a frozen migration source, not a lock or proof that
all old pages have stopped writing. The candidate duplicates raw data;
it is not yet the compressed incremental engine. Pending operations
of other pages, unavailable storage, browser eviction, power loss and
real-device capacity remain separate acceptance conditions.
