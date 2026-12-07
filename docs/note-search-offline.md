# Deferred note search and offline recovery

The full compound-verb and live-note projection is no longer in the initial
JavaScript. The first explicit search (or search focus) retrieves the
content-hashed note JSON independently of the larger daily lesson index.

In secure contexts, a successful download is verified against a SHA-256
digest embedded in the release, decoded, and stored in Cache Storage. An
exact-version cached copy is used before network access on later visits.
Only the note asset is saved; search queries, study progress and notebooks
are never stored by this cache or sent anywhere. Invalid cached bytes are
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
