# CI critical-path optimization (PR #50)

## Measured baseline

PR #49, head 074fd7e3091e6f40b868f7e85ecc70ecd7f84927. Pages run
48019993785, Rust/WASM run 48019993802 and IndexedDB run 48019993757
all passed. The following values are approximate elapsed intervals derived
from timestamped GitHub job logs, not controlled repeated comparisons.

| Job / step | Seconds |
| --- | ---: |
| Pages build job | 64.7 |
| Unit test step | 30.8 |
| Browser test steps, shards 1–6 | 48.7 / 55.4 / 55.8 / 73.4 / 96.5 / 63.2 |
| Slowest complete browser shard job | 129.3 |
| Performance job | 239.5 |
| Exact site benchmark | 131.5 |
| Five Node-only storage experiments | 80.1 |
| Rust/WASM complete job | 69.1 |
| Rust lab browser installation | 48.7 |
| Firefox lab dependency installation | 41.3 |
| WebKit lab dependency installation | 50.3 |

The performance job is outside the deployment critical path, but contributes
to PR validation completion. Its independent workloads need not be serialized.

## Changes

- Retain the exact-archive site and snippet benchmarks in the existing
  performance job. Move the five storage experiments to performance_storage
  on a separate runner with the same post-validation condition and checkout
  ref. No browser download, dist extraction or npm dependency installation
  is needed by those Node-only scripts. Preserve every original sample count,
  assertion and artifact name. Both jobs must succeed for the workflow to pass.
- Keep all six browser shards, two workers per shard, unit tests, release
  archive checks, deployment conditions and validated-build reuse unchanged.
- Keep production browser font, MP3 and launch checks unchanged.
- For the isolated IndexedDB and Rust/WASM labs, install the selected
  Playwright browser binaries first. Probe a real loopback page, WebAssembly
  compilation and IndexedDB write transaction in each engine. If an engine
  fails, install its full system dependencies and repeat the probe. A failed
  installation or final probe still fails CI. No cached browser executable
  or Rust compiler is trusted or reused across jobs.
- Add tests covering the new workflow contract and fast/fallback installer
  paths; include actual browser probe elapsed time in workflow logs.

## Evaluation

Compare successful PR #50 job log timestamps with the baseline. Report the
union of overlapping job intervals for critical-path elapsed time, rather
than adding parallel durations. A separate runner may increase billed runner
minutes even if completion is faster. Browser fast-path setup may fall back
on hosted images lacking dependencies. Do not claim a measured gain until CI
completes. No timing threshold, skipped correctness gate or production data
change is introduced.

The previous experiment showed that numeric JS captures most of the Rust
kernel's benefit: at 100k unique rows, 292.85 ms original TypeScript,
80.56 ms numeric JS, 73.08 ms WASM (complete compute medians, no storage/UI).
Firefox's hosted results do not favor mandatory WASM. The optimized numeric
representation should be considered separately at production admission.
