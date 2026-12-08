# Opt-in storage shadow preview (PR #57)

This is the default-off, read-only compatibility pilot, not a migration or
production write-authority change. The history page exposes the lazy-loaded
panel only with the explicit storage-preview=1 URL parameter. The user
must click the verification action before any preview DB is opened. No
persistent activation flag, remote upload or source deletion.

The pilot uses the real mixed engine's seed/read path on a dedicated
database, not the existing lab or production journal. An exclusive
Web Lock prevents concurrent cooperating previews; unsupported locks and
busy peers fail closed. Bound the sample to 12,000 journal rows and
4 MiB UTF-16 text units; never truncate. Validate all four durable legacy
stores and exact journal bytes, seed and read the isolated copy, compare
the decoded records, reobserve the source, and report matching sampled
snapshot or source advanced. Clear only the dedicated preview database
on success or failure; explicit cleanup is available for abandoned
preview copies. Ending preview removes the URL flag. A cleanup failure
is a failure, not a successful verification.

This cannot detect all suspended old writers, guarantee a cross-store
atomic snapshot, or include pending in-memory operations. The production
SharedStorage remains the sole authority. No cutover is authorized by a
matching preview result. Automatic write migration, dual-write fallback,
and destructive retirement remain blocked until their separate safety
gates are met. Browser tests verify default-off behavior, actual
four-store read parity, preview cleanup, return to legacy UI, and failure
injection. Prior mixed-engine and backup tests remain mandatory.
