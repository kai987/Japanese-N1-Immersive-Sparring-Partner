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
