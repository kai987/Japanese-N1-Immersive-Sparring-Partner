import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadCachedThumbnail, staticWebpDimensions, storeCachedThumbnail, validCachedThumbnail } from '../scripts/lib/mangaThumbnailCache.ts'
import { allowMangaPrefetch } from '../src/lib/mangaPrefetch.ts'
import { chooseCoverThumbnail, coverThumbnailThreshold } from '../scripts/manga-thumbnail-plugin.ts'

test('only foreground, online and non-metered/slow sessions can prefetch', () => {
  const ok = { online: true, visible: true }
  assert.equal(allowMangaPrefetch(ok), true)
  assert.equal(allowMangaPrefetch({ ...ok, connection: { effectiveType: '4g' } }), true)
  assert.equal(allowMangaPrefetch({ ...ok, online: false }), false)
  assert.equal(allowMangaPrefetch({ ...ok, visible: false }), false)
  assert.equal(allowMangaPrefetch({ ...ok, connection: { saveData: true } }), false)
  for (const effectiveType of ['slow-2g', '2g', '3g']) assert.equal(allowMangaPrefetch({ ...ok, connection: { effectiveType } }), false)
})
test('cover generation is size bounded, leaves small covers untouched and never rewrites originals', () => {
  const small = Buffer.alloc(coverThumbnailThreshold)
  assert.equal(chooseCoverThumbnail(small, () => { throw new Error('small images must not be encoded') }), undefined)
  const source = Buffer.alloc(coverThumbnailThreshold + 1, 7), before = Buffer.from(source)
  const webp = (n: number) => { const b = Buffer.alloc(n); b.write('RIFF', 0); b.writeUInt32LE(n - 8, 4); b.write('WEBP', 8); return b }
  assert.equal(chooseCoverThumbnail(source, () => webp(source.length + 1)), undefined)
  const thumb = webp(300)
  assert.equal(chooseCoverThumbnail(source, () => thumb), thumb)
  assert.throws(() => chooseCoverThumbnail(source, () => Buffer.from('invalid')), /did not return WebP/)
  const incomplete = Buffer.from(thumb); incomplete.writeUInt32LE(0, 4)
  assert.throws(() => chooseCoverThumbnail(source, () => incomplete), /did not return WebP/)
  assert.throws(() => chooseCoverThumbnail(source, () => thumb.subarray(0, 24)), /did not return WebP/)
  assert.deepEqual(source, before)
})

// A structurally valid VP8L header is enough for cache-container unit tests;
// real decoder correctness is independently exercised against actual covers.
function webpHeader(width: number, height: number, padding = 0) {
  const body = Buffer.alloc(5 + padding)
  body[0] = 0x2f
  body.writeUInt32LE((width - 1) | ((height - 1) << 14), 1)
  const bytes = Buffer.alloc(20 + body.length + body.length % 2)
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WEBPVP8L', 8)
  bytes.writeUInt32LE(body.length, 16); body.copy(bytes, 20)
  return bytes
}
test('content-addressed thumbnail reuse rejects changed originals, corrupt entries, oversized images and malformed headers', () => {
  const directory = mkdtempSync(join(tmpdir(), 'manga-cache-test-'))
  try {
    const source = webpHeader(1200, 1800, 80_000), thumb = webpHeader(480, 720, 100)
    assert.deepEqual(staticWebpDimensions(thumb), { width: 480, height: 720 })
    assert.equal(loadCachedThumbnail(directory, source), undefined)
    storeCachedThumbnail(directory, source, thumb)
    assert.deepEqual(loadCachedThumbnail(directory, source), thumb)
    const changed = Buffer.from(source); changed[30] = 1
    assert.equal(loadCachedThumbnail(directory, changed), undefined)
    assert.equal(validCachedThumbnail(source, webpHeader(481, 720)), false)
    assert.equal(validCachedThumbnail(source, webpHeader(480, 480)), false)
    assert.equal(staticWebpDimensions(thumb.subarray(0, thumb.length - 1)), undefined)
    const path = join(directory, readdirSync(directory)[0])
    const record = JSON.parse(readFileSync(path, 'utf8'))
    writeFileSync(path, JSON.stringify({ ...record, sha256: '0'.repeat(64) }))
    assert.equal(loadCachedThumbnail(directory, source), undefined)
    storeCachedThumbnail(directory, source, thumb)
    assert.deepEqual(loadCachedThumbnail(directory, source), thumb)
  } finally { rmSync(directory, { recursive: true, force: true }) }
})
