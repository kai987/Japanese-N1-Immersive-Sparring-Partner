#!/usr/bin/env bash
# Hosted N1 builds may run on images that do not include FFmpeg.
set -euo pipefail
# Never skip installation merely because an Actions cache key hit. Re-read
# and validate every required original/derivative pair first.
if [[ -n "${N1_MANGA_CACHE_DIR:-}" ]] && node scripts/check-manga-thumbnail-cache.ts; then
  echo 'All required manga thumbnails verified; FFmpeg is unnecessary for this build.'
  exit 0
fi
has_encoder() {
  command -v ffmpeg >/dev/null 2>&1 &&
    ffmpeg -hide_banner -encoders 2>/dev/null | grep -E '[[:space:]]libwebp[[:space:]]' >/dev/null
}
if ! has_encoder; then
  sudo apt-get update -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30
  sudo apt-get install -y --no-install-recommends -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 ffmpeg
fi
has_encoder || { echo "FFmpeg libwebp encoder unavailable" >&2; exit 1; }
ffmpeg -version | sed -n '1p'
