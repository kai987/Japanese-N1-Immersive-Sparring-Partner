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


## Same-release search-thread comparison

After the ordinary site samples, the report includes three paired Worker and
forced main-thread fallback trials on the same built release, alternating
order. Each uses a fresh 390×844 context, fourfold CDP CPU throttling of the
page target, and identical server-side gzip pacing of both search-index
responses (80 ms initial delay, 625,000 bytes/s per response). This is a
controlled narrow-screen/main-thread stress test, not a physical phone or a
real mobile-network trace. CDP page CPU throttling may not slow a dedicated
Worker equally. Both modes must yield identical grouped result signatures
and actually use the intended backend. Record first/warm action latency and
the document Long Tasks API count, total and maximum duration. Zero means
no observed task of at least 50 ms, not zero CPU work. The additional samples
are reported separately as threadComparison; normal site metric definitions
and the existing historical comparison are unchanged. Timing remains
observational, not a release gate.
