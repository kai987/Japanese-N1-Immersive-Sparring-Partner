# Dedicated search thread (candidate)

The V3 index is included in this experimental branch; V3 alone is not yet
accepted. The same project-search engine loads and decodes both release
indexes, performs ranking/snippets, and retains its query cache in either a
dedicated module Worker (default) or the main-thread fallback. No decoded
full-index object crosses the Worker boundary. The Worker starts only after
focus or a committed query. Both resources remain independently retryable,
and the release-specific validated note cache works in either backend.
The controller admits at most one search request and replaces pending work
with the latest query/preview limit. Responses from obsolete input,
resource revisions, or disconnected Workers cannot become visible. IME,
keyboard navigation, and existing anchors remain handled by the UI.

Unsupported, blocked, crashed or unresponsive Workers fall back once to
the main-thread implementation and reload only requested resources. The
fallback code is in the initial JS so that it remains available if a
Worker script cannot load after the document has gone offline. A failed
HTTP request is a resource error, not a Worker crash. A first-ever offline
search still cannot retrieve an index that has never been downloaded.

Tests check lazy startup, complete V3 corpus parity, coalescing, clearing,
independent retry, unavailable Worker, startup failure, runtime failure,
and real Worker/fallback rendered result parity. All previous browser
and exact-release checks remain in force. Performance must be evaluated
with the same release and workload, including main-thread responsiveness,
not simply the total response time on loopback.


The exact-release CI report now includes an alternating same-build A/B test:
three paired trials, page CPU throttling ×4, identical server-paced gzip
responses for both backends, and first/warm search latency plus main-thread
long task count, total and maximum. Each pair must have the same result
signature and the intended backend. The worker itself may not be throttled
by the page-target CPU setting; this does not simulate a physical phone.


### Four-way encoding decision

The follow-up benchmark compares both compatible lesson encodings with
the same production controller and both execution backends. Four fresh
contexts per combination are tested at fast gzip loopback and paced
gzip, with balanced order. The alternative encoding is derived and
checked against every decoded field, then served solely in benchmark
memory. It is never added to the production archive. The measured
outcomes include both cold and warm latency, document long tasks and
exact result signatures. Acceptance must consider fast and paced
conditions, not infer worker benefits from reduced main-thread heap
alone or mistake page CPU throttling for equal worker CPU throttling.
