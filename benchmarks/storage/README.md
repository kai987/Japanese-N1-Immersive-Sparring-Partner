# Long learning history stress and exact replay reuse

The append-only journal remains the durable authority. An optional
in-memory memo retains the exact ordered journal key/value bytes and
projection input of the last clean replay. Every refresh still enumerates
and reads actual bytes. A hit skips decode, validation, sorting and replay,
not storage reads. Local writes keep both scans. Changes, pending writes,
failures and rejected operations invalidate reuse. A newly written
projection is not assumed to be an idempotent replay input. Forced retry
still probes storage. The cap is 12,000 rows and 2 Mi UTF-16 units including
keys and projection. Larger histories fall back to full replay. This
trades bounded additional memory for CPU savings; no deletion, compaction,
migration or delayed persistence.

Run npm run bench:storage for five alternating trials per 1k, 5k, 10k
operations with the memo disabled/enabled. Independently generated
expected state covers repeated vocabulary/grammar marks, reading attempts
and study days. Report cold restoration, unchanged refresh, save, second
store refresh, reopen and reconstruction from reset projection, along with
actual read/decoder counts. Node uses an O(1) in-memory adapter. Real
browser tests separately seed all three sizes in localStorage, verify a
real save and peer UI synchronization, preserved attempts and reload.
No machine-dependent timing gates. The performance job retains raw paired
samples. Actual learners' data is never used. Quota and concentrated
attempt-history growth remain distinct risks.


## Changed-input replay hot path

Native Set membership is used only for dense string lists (including
study dates); mixed/object members keep canonical JSON semantics and
cloning. Primitive stableValue avoids the object-key replacer. Decoded
journal rows retain the original exact byte string as their validation
cache identity instead of reserializing a parsed row. An altered row,
including whitespace changes, is revalidated. No durable reads or
operations are removed.

To compare against the first PR #34 commit (cf7bf5fcdc59f06cf7bebeee9a4a06a9f757552a),
check it out separately and run npm run bench:storage:compare -- /path/to/reference
/tmp/storage-compare.json from the candidate root. The reference and
candidate both enable exact replay; five alternating pairs compare cold,
unchanged, save, peer sync, reopen and recovery at 1k/5k/10k, check full
state and read counts, and record source SHA-256 hashes. 300 differential
mixed/string membership histories check the original canonical replay.
Timing remains observational. Full browser and Node CI is still mandatory
before merging; a passing local subset is not a substitute for CI.


## Bounded validation and preordered replay

A separate bounded validation cache retains exact raw journal identities
and deterministic initial-schema checks: up to 12,000 IDs and 2 Mi UTF-16
units per store, including IDs. Changed bytes never reuse a check; IDs
absent from the current deduplicated journal and pending writes are
pruned. Nonresident rows still receive normal validation and replay.
This does not bound every part of total storage memory: the live durable
projection, existing once-only rejection notices, and temporary replay
objects are separate. In particular, it does not fix localStorage quota
or replace the append-only format.

SharedStorage now uses the already-sorted unique mutation sequence for
each bulk replay and each accepted subsequence, including recovery.
Public applyStorageMutations retains its original sorting and last-ID
deduplication contract. No durable read is removed or delayed. The
storage benchmark reports seven alternating paired measurements of
canonicalization-plus-replay versus preordered replay on the exact same
mixed histories. These isolated measurements do not claim browser save
latency improvement. Full state checks and all existing CI gates remain.


## Ultra histories and quota recovery

The 20,000/50,000 mixed-operation cases run against the unbounded indexed
Node adapter; three repeated samples retain the existing cold/save/sync/
reopen/reconstruction assertions. This tests algorithmic growth, not a
claim that every browser can store 50,000 journal rows. A deterministic
2.5 Mi UTF-16-unit adapter tests the failure boundary. Chromium separately
attempts 50,000 rows in an isolated origin, checks the exact accepted
prefix, and reports the actual quota result. Browser quota accounting is
implementation-dependent; do not infer it solely from UTF-16 size.

The real browser quota-full test fills only a disposable fixture key,
performs a real learning-card action, downloads the current records
offline and verifies the pending edit in the file. Only that fixture key
is removed before retry; original journals remain unchanged. A
beforeunload listener exists only while unpersisted journal operations
are pending; it is removed after durable appends succeed, even if the
derived projection subsequently fails. Browser unload prompts are best
effort, especially on mobile. They do not create durable backups.

The failure notice provides an offline-capable direct backup button,
including pending edits when the readable projection can be reconstructed.
Exports retain the established version-1 backup format, use compact JSON
when necessary, and explicitly flag exports above the existing 2 MiB
import limit without truncation. Import remains non-destructive. No
automatic eviction, compaction, migration, deletion, or IndexedDB switch.
