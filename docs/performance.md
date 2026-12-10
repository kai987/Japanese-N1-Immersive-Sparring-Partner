# Learning app performance and recovery

## Runtime data boundaries

The initial catalog contains navigation metadata and the latest verified lesson.
Historical lessons remain separate hashed JSON assets. A lightweight compound
catalog supplies word links without importing full compound or live-unit content.

Audio metadata is emitted per `lesson/DATE`, `live/UNIT`, and `compound/SERIES`.
`AudioScope` loads the active scope, deduplicates concurrent requests, caches
successful responses, and permits failed requests to retry. Recording IDs,
providers, immutable URLs and durations remain unchanged. An archive shard
retains published recordings that no longer have a current teaching reference;
the normal interface does not request that shard.

The first screen retains only the global availability summary. Loading metadata
is distinct from an actual missing recording, so a pending request does not
label a published recording as waiting for synthesis.

The lesson search payload uses a versioned string table. Original and normalized
text remain available; compact matching text is reconstructed after decoding.
Legacy search payloads remain readable by release verification. A smaller
search-only projection keeps compound/live candidates available when the daily
index cannot load. Its normalization waits until the first nonempty query.
Ranking, IME handling, all-result access, keyboard selection and original anchors
remain shared with the existing search implementation.

## Build budgets

`scripts/lib/browserDataBudget.ts` checks every statically reachable initial JS
chunk, including imported chunks. Full audio maps, full live/compound datasets and
source snapshots may not return to that graph. The lesson search index loads on demand and has room for the first cycle and the second 99-day cycle:

| Resource | Raw limit | gzip limit |
| --- | ---: | ---: |
| Initial JavaScript | 1,100,000 bytes | 360,000 bytes |
| Daily search index | 7,800,000 bytes | 2,450,000 bytes |

The first four cycle 2 lessons add about 90 KB raw and 28 KB gzip to the index. An extrapolation from that sample gives about 6.6 MB raw and 2.1 MB gzip for both cycles combined. The raw build and cache limits match and stay below the existing 8 MB response ceiling. Review payload changes if a build hits either cap. File
size comparisons are not measurements of LCP, INP or real-device startup time.
The release manifest lists and hashes all emitted audio metadata. Deployment
verification also validates the decoded scope and search references.

## Navigation and recovery

`useAppNavigation` uses the same parser for startup, hash changes and browser
history. Ordinary selections are represented by `date` and `section` parameters.
Existing `#practice/DATE/CATEGORY/ID`, `#compound-verbs/SERIES` and
`?live-unit=UNIT#live-reactions` links remain valid.

Lazy pages have error boundaries. Missing/retired lesson or audio metadata offers
an explicit page refresh; temporary failures offer retry. Refresh keeps the URL
and search query. Unsubmitted answer drafts use tab-local session storage with a
content/history revision, never enter scored progress or backups, and are cleared
after submission/cancellation. Blocked tab storage does not prevent answering.

Page markup lives in `src/pages`. `App` coordinates navigation, saved learning
state and focus. The content shell owns outer module edges; learning cards and
review styles own their internal layout.

## Learning-record replay

Attempt signature counts are aggregated once per stored history. A synchronous
update can reuse parsed values only while the raw bytes remain identical; it still
reads keys and bytes again to observe concurrent tabs. This temporary cache is
discarded after the update. Journal formats, old duplicate records and failed-write
recovery are preserved. Journals are not deleted or compacted without an explicit
old-tab/operation-acknowledgement design.

## Verification and CI reuse

The complete date/question isolation matrix runs against `getLessonReviewItems`,
the same selector used by the UI. Browser tests retain each historical date's
category links and all legacy answer/identity checks, plus representative cross-day
navigation, return, retry and reload paths.

Automatic sync can seal a fully tested build for its exact source tree and release
commit. Pages verifies the source repository, workflow, branch, run attempt, each
successful gate, parent relationship, checkout tree and every artifact byte before
reuse. Missing or mismatched proof falls back to all normal Pages checks. Every
Pages run still retains its own release manifest and verifies the actual live
files after deployment. See `docs/automation/README.md` for the full contract.

Useful checks:

```sh
npm run validate:content
npm test
node --test scripts/n1-automation.test.mjs
npm run build
npm run test:e2e
```

## Live-note search and rendering

Live-note groups keep their original search fields separate from the normalized
search projection. An empty normalized query accepts the group without reading
its body; the first nonempty query prepares its normalized fields once. Build-time
note-index creation consumes only the original fields and avoids preparing a
second normalized copy. Both paths retain the shared source-quotation visibility
rule. Published groups are immutable; replacing a group object creates a new
cache entry.

The live page also keeps its sentence highlighter callback stable until the search
query changes. Updating a group's learning status can then reuse the memoized
sentence rendering. A browser regression checks that marking and unmarking a group
does not repeat sentence segmentation, while a changed query still updates the
highlighted text.

Run `node benchmarks/search/live-groups.mjs` for the isolated projection benchmark.
It checks all 394 current groups against the previous eager implementation for 11
queries and compares seven alternating runs with fresh object identities. The
[2026-12-10 results](../benchmarks/search/results/2026-12-10-live-groups.json), using
Node 24.22.3, measured these medians:

| Workload | Previous eager projection | Lazy projection |
| --- | ---: | ---: |
| Empty query, latest 19 groups | 0.729 ms | 0.005 ms |
| Empty query, all 394 groups | 16.150 ms | 0.117 ms |
| Original field projection, all 394 groups | 17.656 ms | 1.511 ms |

These are local function measurements, not whole-page loading, INP or total build
speed. The full browser suite and existing search/source tests remain release
gates; benchmark timing is observational rather than a CI threshold.

`tests/optimization.spec.ts` covers refresh/draft recovery, bad links, failed lazy
modules, retired lesson metadata, scoped audio loading/retry, external live-unit
history and common content edges on desktop and mobile.

## Offline audio and search experiments

Run the [Rust audio sidecar](../tools/n1-tool/README.md) with
`npm run audio:compare`. The [browser search benchmark](../benchmarks/search/README.md)
compares main-thread TypeScript, a TypeScript Worker, and the same Worker with a
resident Rust/WASM lesson ranker. Its experimental modules are built separately
from the application.

## December CI latency optimization

The successful Pages run 46796720007 (2026-12-02) took 8m38s wall time. Its build job took 55s, while the two browser jobs took 412s and 273s. Browser installation alone took 286s on the slower mirror (principally Ubuntu system/font packages); the other shard spent 232s on tests. The full daily sync run 46787835995 spent 181s installing browsers and 239s running 343 browser tests. Queue delays during the GitHub incident are separate from execution time.

Use four Pages shards with two workers each and keep the daily before-commit gate intact. Interleave the existing historical legacy and category-navigation browser cases by date so the expensive cases are not concentrated in one contiguous shard. The pinned Chromium headless shell is sufficient for the unchanged headless test configuration; preflight checks browser launch, MP3 support and CJK font coverage, falling back to the official full dependency installer when necessary. An optional exact-key runner font cache avoids repeat font downloads; it contains no browser binaries, site data or release proofs. All jobs still test the same verified archive, retain failure evidence and require the complete set of browser tests to pass before deployment. Cold-cache, fallback and warm-cache timings must be measured separately; do not infer actual speedup from the planned parallelism.

### December 10: overlap unit and browser verification

By December 10 the Pages matrix used six shards with two workers each. The following successful runs are the baseline before moving unit tests out of the build job. Times are GitHub job/step durations, not local benchmark estimates; queueing and Pages service time also affect total elapsed time.

| Run | Release path | Build job | Unit step within build | Browser test steps | Deploy job |
| --- | --- | ---: | ---: | ---: | ---: |
| [48385307761](https://github.com/kai987/Japanese-N1-Immersive-Sparring-Partner/actions/runs/48385307761) | Ordinary main push, December 9 | 74 s | 33 s | 54–110 s | 41 s |
| [48511642809](https://github.com/kai987/Japanese-N1-Immersive-Sparring-Partner/actions/runs/48511642809) | Ordinary main push, December 10 | 83 s | 50 s | 63–106 s | 77 s |
| [48512941982](https://github.com/kai987/Japanese-N1-Immersive-Sparring-Partner/actions/runs/48512941982) | Exact validated audio build reuse | 21 s | Already certified in source run | 63–109 s | 68 s |

In the December 10 ordinary push, installing dependencies took 2 s, typechecking 2 s, content and audio validation 1 s each, and the Vite build 5 s. Unit execution was the largest serial step before browsers could start. The complete unit suite now runs in its own job after build, alongside the six browser shards, with its existing command and concurrency unchanged. This removes the unit step from the browser-start dependency chain, while deployment and optional performance reports still require its success. Failed, cancelled, or unproved skipped gates cannot authorize publication. Exact artifact reuse continues to require the original source-run, commit/tree and byte-inventory checks.

The new unit runner adds a checkout and dependency install. The expected benefit is therefore a shorter critical path on ordinary builds, not less total runner work. Reused audio builds already certified unit tests and are not expected to gain from this scheduling change. Measure the resulting hosted runs before stating a speedup; variation in runner scheduling, browser workloads and Pages publication time remains separate from the removed dependency.
