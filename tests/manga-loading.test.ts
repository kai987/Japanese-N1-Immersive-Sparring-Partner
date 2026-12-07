import test from 'node:test'
import assert from 'node:assert/strict'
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
