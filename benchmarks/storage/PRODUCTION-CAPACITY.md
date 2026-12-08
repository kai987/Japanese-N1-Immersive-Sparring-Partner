# Storage roadmap stage 63: actual production mixed capacity (PR #64)

Event-v2 UI operations persist newly derived immutable answer additions
rather than the entire already-observed history. The fast diff checks the
shared observed prefix; general import compares canonical multiplicities.
Removal of existing attempts is rejected. Old v1 history evidence and
legacy replay remain unchanged.

The event-v2 reducer applies only admitted ordinary operations, shares
unaffected maps and immutable historical attempts, and incrementally
appends canonically later groups. If an out-of-order clock or timestamp
requires rebuilding, use the complete event sequence and stable timestamp
sort. The validated anchor and the explicitly admitted primitive fields
preserve the decoded schema; missing explicit history and total attempt
capacity still fail closed. Legacy-v1 retains the original validation
path. Differential tests compare the independent full event projection,
including late and equal-time answers and all four stores.

The dedicated hosted-browser capacity job exercises the actual production
IndexedDB stage/deliver/reconcile/restore interface on a disposable loopback
origin. Seed 2,000 undated repeated legacy attempts, then commit 50,000 or
100,000 mixed operations with 128-operation transactions. About half are
answer events, including a concentrated history, and the rest cover
vocabulary, grammar, dates, lesson completion, live marks and theme.
Inject a failed delivery near the midpoint, reopen, verify retained
pending evidence and retry. Reconcile an unaware old writer, verify exact
ID retry at capacity, reject a genuinely new event over 100,000 rows,
verify every 10,000-row checkpoint against an independent event oracle,
close/reopen, measure unchanged warm reads, export a full archive and
atomically restore in a separate context. Require exact projection digest
and empty pending queue. Report batch stage/deliver median and p95,
elapsed write time, cold read pages, warm read, archive bytes and restore.
50k in Chromium/Firefox/WebKit and 100k in Chromium are required.
No fake capacity bypass, real user data, timed-result fabrication or
physical-device guarantee. These are hosted-browser measurements with
batched actions, not 100k individual DOM interactions or a claim of a
sub-second cold load. Actual results must be reviewed before default
enable. The 100k cap remains explicit, and no legacy deletion or automatic
rollback is authorized by this PR.
