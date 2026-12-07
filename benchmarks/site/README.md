# Exact-release site performance

Sequential, isolated Chromium benchmark of the production build, separate from
the functional Playwright suite and Rust/TS search kernel experiment. It never
opens a real learner browser profile. All learning records in a sample are
synthetic and disappear with its temporary context.

## Run

Use Node 24, install dependencies and Chromium, and build the same commit.
For optimized shelf thumbnails install FFmpeg with libwebp.

    npm ci
    npx playwright install chromium
    npm run build
    N1_SITE_ROUNDS=7 npm run bench:site -- /tmp/n1-site-baseline.json

    # After building the candidate commit, on the same machine:
    N1_SITE_ROUNDS=7 npm run bench:site -- /tmp/n1-site-candidate.json
    npm run bench:site:compare -- /tmp/n1-site-baseline.json /tmp/n1-site-candidate.json

N1_SITE_ROUNDS is 3–30 (default seven). The comparison labels changed hardware,
software or lesson corpus; it does not certify equal performance across
machines. Save important release baselines outside CI artifact retention.

## What is measured

Alternate fresh desktop (1440×1000) and narrow mobile (390×844) contexts,
DPR 1, reduced motion, sequentially in headless Chromium.

- Cold navigation to visible hero and two animation frames.
- First global search including the downloaded index, and a second distinct
  query after the index is loaded.
- Navigation to manga shelf and loading/decoding every cover, including
  deliberate scrolling to load below-fold covers.
- Opening a fixed original manga page, then turning one page after a fixed
  400 ms reading dwell (not included in turn latency).
- A real vocabulary-card click with 100 preexisting synthetic journal rows:
  durable localStorage and visible state, then visible synchronization in a
  second tab. The second-tab number is cumulative from the same click.
- Renderer JS heap after explicit GC on the home page and after the full flow;
  not process RSS, browser-wide memory, or image decoder memory.
- Unique requested initial JS/CSS and shelf image assets, raw and (JS/CSS)
  per-file gzip sizes. Asset sizes and hashes match the release manifest.
- Optional completed CI job and step timings, including parallel shards
  separately and elapsed span from earliest start to latest completion.

The loopback server serves release files from a Pages-like subpath with raw
HTTP bytes and immutable hashed assets; no real network or physical mobile CPU
is simulated. Timings include Playwright driver/wait overhead and two animation
frames, not real-user INP or LCP. Small-sample P95 is nearest rank (the maximum
with five samples). Reports include raw samples, environment, release manifest
digest, source checkout, lesson/index fingerprints and CI run.

## CI integration

PRs with full build and browser validation run the performance job after the
ordinary gates. For main, dispatch the existing Pages workflow with
performance_report=true and without validated_run_id. Routine main pushes,
audio sync and unchanged/reused browser-validation paths add no benchmark
runner. The performance job consumes the exact SHA-256-checked Pages archive;
it does not rebuild or publish anything. Deployment never depends on
performance. Reports are retained 30 days as n1-site-performance-<attempt>.
A failed functional measurement is visible; noisy elapsed times are not release
thresholds. Existing exact asset, build-budget and functional tests remain hard
gates. Future timing limits should be calibrated on repeated same-environment
runs rather than one sample.

The search-kernel benchmark remains available under benchmarks/search.


## Four-way search matrix

After the unchanged ordinary exact-release measurements, compare V2-main,
V2-Worker, V3-main and V3-Worker using the **same** production application.
The benchmark verifies the released lesson index and reconstructs the other
encoding from the decoded corpus. Both encodings must restore every field
exactly. Only the loopback matrix substitutes that alternative index and
its pinned digest literal in verified in-memory JS copies. The deployment
archive and its manifest are never modified; verification remains enabled
in both modes. The note index stays byte-identical.

Each combination runs four fresh 390×844 Chromium contexts per network:
fast gzip loopback and paced gzip (80ms initial delay, 625,000 bytes/s per
response). Balanced Latin-square ordering gives each mode each position
once and alternates network order. The page target has ×4 CPU throttling;
a dedicated Worker may not receive equal CPU throttling. Each sample checks
the actual backend, exactly one fetch per index, no premature fetch on
startup, verified result signatures and first/warm action latency. It
records document long-task count, total and maximum duration. Zero means
no observed task lasting 50ms or more, not zero CPU work.

The JSON report retains all 32 raw samples, medians, nearest-rank P95,
the common decoded corpus counts, both actual encoded asset hashes and
sizes, and signatures. The ordinary exact-release measurements continue
to use only the actual release files. The older threadComparison field
contains the V3 paced subset; searchMatrix contains the full comparison.
These are lab measurements, not field INP, real phone or mobile carrier
measurements. Do not choose an encoding solely by raw byte savings.


## Persistent search cache comparison

Three fresh contexts each perform a first complete search, then reload the
document and search the same release with its verified Cache Storage entries.
Both use the actual V3 release, Worker backend, narrow viewport and paced
network. The report records first-use and cached-document latency, document
long tasks and avoided raw/gzip bytes. Cached queries must produce identical
results and zero additional index requests. These are index-transfer savings,
not total site download savings or real mobile carrier measurements.
