# N1 audio on Cloudflare R2

The Worker binds only the private bucket `n1-audio`. The client base and the authenticated upload path live in `scripts/lib/audioUpload.ts`. The site reads immutable MP3s without a credential. The background uploader first checks the public object and only sends new bytes after a 404. A 409 requires a full read and digest comparison.

## Provision or update

1. From the repository root on the publishing Mac, run `node scripts/install-audio-worker.ts --prepare-r2-key`. This prepares a separate Keychain item and fingerprint without changing the LaunchAgent or its schedule. Never display the helper's `get` output.
2. In this directory, confirm the intended Wrangler account, create the private bucket if absent and run `wrangler deploy`. Configure the upload verifier using `wrangler secret put UPLOAD_TOKEN_SHA256 < "$HOME/Library/Application Support/N1 Audio/r2-upload.sha256"`. Missing configuration disables writes. Keep the old backend and credentials intact.
3. Check the Worker hostname against the client base and the R2 provider in `src/data/audio-sources.json`. Exercise an authorized insertion, denial of an unauthorized request and invalid path, immutable conflict, range response, and complete GET. Check the downloaded hash, byte count and measured duration.
4. Existing LaunchAgents pick up the new client on their next eligible fast-forward. Only use the full installer to set up a new service. Keep receipts, pending speech and the daily latch.

## Recovery

Keep the previous Supabase bucket, its function and the original Keychain helper. The migration preserves keys of the form `morioki-normal/<id>--<sha256>.mp3`. Before switching back, reconcile any recordings published only to R2 since cutover and verify them at the recovery origin. Restore matching provider metadata, validator and upload client together through a reviewed release. Verify the exact Pages artifact and real playback. Do not overwrite newer lesson metadata or purge either store.
