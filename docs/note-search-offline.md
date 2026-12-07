# Deferred note search and offline recovery

The full compound-verb and live-note projection is no longer in the initial
JavaScript. The first explicit search (or search focus) retrieves the
content-hashed note JSON independently of the larger daily lesson index.

In secure contexts, a successful download is verified against a SHA-256
digest embedded in the release, decoded, and stored in Cache Storage. An
exact-version cached copy is used before network access on later visits.
Both public index assets may be saved; search queries, study progress and
notebooks are never stored by this cache or sent anywhere. Invalid cached bytes are
discarded, network or quota errors do not prevent using other available
search results, and at most two note versions per asset directory are kept.
An unavailable Cache Storage API falls back to a normal network request.

A first-ever cold visit that goes offline before the complete index has
been downloaded cannot provide full note search. This is the explicit
tradeoff for avoiding the full note payload on startup. The interface
preserves the query, gives independent retry/refresh actions, and never
claims a partial or stale index is complete. Once downloaded, the current
page can search offline even when storage persistence is unavailable.
Opening a new offline document still depends on the application itself
being available; this is not a full offline PWA.

Run the existing exact-archive browser suite, including cold offline,
same-version reload, bad cached/network digest, independent retry, query
clearing, IME, and release refresh tests. The release manifest includes
the separate index and the live verification checks its bytes and schema.


### Daily lesson index persistence

The selected production V3 Worker also pins the daily lesson index SHA-256
in its asset configuration. Both execution backends share the same verified
JSON cache loader. The lesson cache is separate (n1-lesson-index-v1) and
stores at most two versions per application asset directory after a
successful write, at most 6,000,000 raw bytes each. Notes retain their
existing cache (n1-note-index-v1, two versions, 2,000,000 bytes each).
Storage limits are best-effort under concurrent writes and browser quota;
current-version URL and digest validation always applies. Network responses
can accept the compatible V2 format up to 8,000,000 bytes but only objects
within the persistent storage limit are retained. Without Web Crypto or
Cache Storage, the existing schema-checked network path remains available;
persistence is disabled without a digest verifier. Never fall back to a
different release's cached data. Invalid or corrupt bytes are removed and
the exact resource is retried. This is not an offline app shell or full
PWA: a fresh document and individual archived lessons still need to be
available independently.

Regression tests include offline document reload with both indexes, partial
recovery when only the notes are cached, wrong network digest, cache
corruption, quota/permission failure, version eviction and Worker crash
while offline. The existing four-mode benchmark remains honest by replacing
the alternate encoding's digest only in the loopback server's verified
in-memory JS copy; it never weakens the production loader.
