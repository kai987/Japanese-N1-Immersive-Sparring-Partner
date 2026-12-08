# Storage migration: old-writer reconciliation (roadmap stage 61)

This isolated IndexedDB lab extends the compact engine with an event-v2 replay mode. **Legacy remains authoritative; this PR does not activate a production writer or modify localStorage.**

- A verified, frozen four-store legacy projection is the initial anchor. The original row names, raw evidence and maximum legacy clock are retained in a checksum-protected frontier.
- Post-anchor answer additions are immutable events, not repeated inferences from legacy before-arrays. Distinct identical answer attempts are retained, exact committed operation retries are idempotent, and an ID already present in the anchor cannot be accepted as a new event.
- Capture legacy updates with the admission validator. Only append-only journal evidence is eligible. A changed projection must match the canonical replay from the original raw projections plus the current journal; an ambiguous projection, deleted/rewritten row, or clock at/below the anchor floor stops reconciliation for recovery review.
- The compact commit, head and frontier update share one read-write transaction. A failed compare-and-swap or injected abort leaves the previous acknowledged frontier intact. Reopen and retry against the current head.
- DB schema v3 adds the legacy frontier store; existing legacy-v1 compact lab scopes retain their previous digest and replay rules.

## Acceptance and remaining gates

Unit and three-browser tests cover repeated answers, historical ID rejection, exact retry, an unaware old tab, failed transaction, source divergence and preservation of unrelated localStorage bytes.

This is not a guarantee that every old page can be fenced. Web Locks and notifications do not stop pre-upgrade scripts. Clock-regressed operations and projection-only edits are preserved as evidence instead of guessed at. The frontier retains raw source and validation is deliberately bounded; it is not yet a large-history performance result. Production activation still needs a generation-bound authority protocol, verified export/restore of the entire compact journal and pending batches, startup/read/write reconciliation, capacity measurements and a lossless rollback admission gate. A stale legacy projection must never be used as automatic fallback after a new IndexedDB-only write.

PR numbering: actual PR #60 is an independent dictionary enhancement, so the storage roadmap stage 60 is PR #61 and stage 61 is this PR #62.
