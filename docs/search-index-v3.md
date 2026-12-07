# Lossless V3 daily lesson search index

V2 interned both original and build-normalized strings. V3 interns metadata
and original text, deduplicates original/normalized pairs, and encodes the
normalized field as null (same original), a full string-table reference, or
a deterministic UTF-16 patch. Positive integers copy that many source code
units, negative integers skip source code units, and strings insert exact
literal text. An unused source suffix is omitted. All references and copy/skip
bounds are checked; all pairs decode once, sharing normalized and compact
strings. No runtime NFKC/locale normalization is used to reconstruct the
build-normalized fields. The existing query normalization, ranker, search
destinations, ordering, labels and snippet source are unchanged.

The decoder retains V1 object arrays and V2 packed indexes for old releases
and exact deployment verification. The packer verifies every patch against
its source normalized string and falls back to a full string reference when
a patch would be larger in UTF-8 JSON. No new runtime dependency or WASM.

The unit suite compares V3 and V2 against the complete current lesson index,
including every field and grouped/expanded results. It prints raw and gzip
sizes for both versions and enforces a material reduction. Additional fixtures
cover width forms, combining characters, non-BMP code points, isolated UTF-16
surrogates, empty strings, unrelated normalized text, duplicate text pairs and
malformed patches. Existing deployment and browser gates remain mandatory.
The site benchmark measures first/warm search with the exact built release;
the prior isolated encoding experiment on a 99-lesson, 7,631-chunk index
yielded about 4.17 MB raw and 1.30 MB gzip versus V2's 6.30 MB/1.53 MB.
These size figures are not end-to-end browser timing results.
