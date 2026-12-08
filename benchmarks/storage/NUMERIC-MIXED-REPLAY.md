# Numeric JavaScript mixed replay (PR #55)

The production replay groups v1 attempt changes by their original path.
For a question with at least 16 changes, intern canonical signatures into
integer IDs, use parallel count arrays and reuse epoch/touched scratch
space for before/add groups. Keep the existing reference implementation
for small groups and explicit differential benchmarks. All source entries
still participate; no journal, schema, backup, ordering or authority change.
Retain the first encounter group's last representative, minimum observed
multiplicity, before-group presence count and total additions. Combine
with the final base exactly as the reference replay does, including
legacy metadata, ties and repeated attempts. The existing canonical
serializer fallback remains mandatory for accessor-backed or nonstandard
objects.

Unit gates compare exact output and input immutability over 3,600 varied
mixed operations and verify getter read bounds. Paired full-replay
benchmarks run 32/128/512/1,000 concentrated rows with distinct and repeated
signatures, one warmup and five alternating samples. Record the true
expanded input entry count; this is not the compact 100k-prefix workload.
The 16-change threshold is provisional and must be reviewed against
measured results. No mandatory WASM, new persistence format, or storage
migration. Merge only after the #54 dependency and full regression gate
pass. No timing claim before measurements.
