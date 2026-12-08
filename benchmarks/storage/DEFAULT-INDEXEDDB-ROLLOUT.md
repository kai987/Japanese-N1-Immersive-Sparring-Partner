# Storage roadmap stage 64: default IndexedDB adoption and safe replay rollback (PR #65)

## Authority selection

- A genuinely pristine learning profile has no four-store projections,
  learning journal rows, production head or migration marker. If the
  required browser APIs are available, initialize one anchored IndexedDB
  generation by default under the shared authority lock. Recheck the
  source and authority before initialization. A second tab waits for an
  in-progress initialization and then re-probes.
- Existing legacy learning data, including saved empty projections and
  damaged evidence, is not silently migrated. The backup-first explicit
  migration panel remains available. A preactivation legacy preference
  (storage-legacy=1, or the app-scoped preference cookie) is honored only
  when no production generation or migration intent exists.
- An interrupted, unseeded migration may be canceled under the lock only
  after verifying that there is no production head or orphan evidence.
  Cancel removes only the intent marker, not any learning records.
- Once a production head exists, every normal startup selects that
  generation even if the URL requests legacy or the preference cookie
  exists. Missing/invalid active authority fails closed into recovery.

## Safe rollback

The compatibility switch uses the same durable IndexedDB generation,
validated commit chain, legacy frontier and pending batches. It replaces
the optimized incremental projection with independent full canonical
event replay using the original generic ordinary reducer and ordered
immutable additions. It supports reading, actual writing, exact retries,
reopen and export. Archives verify with the conservative replay path.
Switching projection implementations does not delete data, overwrite
legacy projections or change generation; a failed save that is still
memory-only must be saved or backed up before navigating away.

This is **not** an automatic rollback to localStorage. That old storage
format has a smaller quota and cannot safely represent every committed
production journal. A stale localStorage snapshot is never a fallback
after production activation. For unavailable/corrupt durable data, keep
the fail-closed recovery and matching-generation empty-database restore
path; no claim that an older backup includes future edits. A real
cross-engine migration back to localStorage is deliberately unsupported.

## Acceptance

Existing legacy regression fixtures explicitly select the preactivation
legacy preference; no existing assertions are weakened. Dedicated tests
use a genuinely unconfigured browser profile, exercise simultaneous
startup, real four-store UI edits, legacy opt-out, existing-data
preservation, preseed cancellation, missing active-head recovery and
same-journal reference mode writes. Hosted Firefox/WebKit and Chromium
lab tests check default authority selection. Randomized event tests
compare both replay paths with the independent oracle. The actual
50k/100k production capacity workflow also reopens the same generation
with conservative replay, verifies parity and performs exact ID retry
at capacity. Report measured cold/warm and conservative timings,
not physical-device guarantees.

Default for new profiles and backup-first migration for existing ones
are the intended release behavior. The actual GitHub PR number is #65
because independent dictionary work occupied #60. No live activation or
deployment is claimed until all required CI and main release checks pass.
