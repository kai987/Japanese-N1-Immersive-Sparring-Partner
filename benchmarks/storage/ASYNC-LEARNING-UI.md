# Real learning UI asynchronous storage adapter (PR #60)

The existing React app is mounted on an explicitly isolated async test
route (storage-lab=1). Normal requests still use the current SharedStorage
singleton and v1 writer. The compact engine is lazy loaded; no new
persistent authority flag, implicit legacy copy or cutover. The route
uses the dedicated lab-real-ui scope with an initially empty record set.
A prominent banner identifies the separate trial records and exposes
save state, retry and exit. The real app is mounted only after an actual
committed snapshot is loaded.

The four learning stores are routed through a typed external-store
context, retaining a stable synchronous legacy setter in normal mode.
Async setters capture the rendered observed value, diff and detach
the exact operation before queueing; keep immutable IDs and logical
clocks on retry. The UI can show a pending projection but only a
committed transaction acknowledges saving. Restore durable pending
batches on open; preserve memory-only operations on failure with an
unload guard. Compact DB schema v2 adds a bounded, generation-bound
SHA-256 sealed pending store. Commit chain append, head and pending
cleanup share one transaction. Exact restaging/retry and bounded stale
CAS retries preserve IDs. Broadcast notifications are hints; a focus
refresh reads actual committed state. No silent legacy fallback.

The existing decoded v1 backup export and import use the active
backend in trial mode. Import is one queued mixed batch; emergency
export includes the displayed pending projection. The raw legacy archive
and preview panel are deliberately unavailable in the isolated trial to
avoid presenting an unrelated backup as current. Full compact archive
export and recovery are required before real-data activation.

Acceptance uses actual production DOM vocabulary/grammar/reading
attempts (including retry), immersion completion, live marks, theme and
backup export; verifies persistence across reload and unchanged legacy
bytes. Inject a failed compact commit after durable staging, close
without unload handlers and reopen to recover. This is a real browser
tab test, not physical power-loss proof. The existing 2 MiB decoded
backup limitation, memory-only pre-stage risk, cross-tab legacy writers,
and large concentrated-history performance remain further gates.
