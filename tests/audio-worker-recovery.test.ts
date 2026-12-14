import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertSameAudioRelease, checkAudioPagesRun, generationTimeoutMs } from '../scripts/audio-worker.ts'

test('batch clock respects both the worker cap and a shorter repair deadline', () => {
  assert.equal(generationTimeoutMs(2), 20 * 60_000)
  assert.equal(generationTimeoutMs(218), 59.5 * 60_000)
  assert.equal(generationTimeoutMs(10000), 100 * 60_000)
  assert.equal(generationTimeoutMs(218, 5000), 5000)
  for (const n of [0, -1, 1.5, NaN]) assert.throws(() => generationTimeoutMs(n))
  assert.throws(() => generationTimeoutMs(2, 0))
})

test('only the successful main Pages run for the audio commit can supply the official artifact', () => {
  const sha = 'a'.repeat(40)
  const run = { id: 17, run_attempt: 2, path: '.github/workflows/deploy-pages.yml', head_sha: sha,
    head_branch: 'main', status: 'completed', conclusion: 'success' }
  assert.equal(checkAudioPagesRun(run, 17, sha), 2)
  for (const fields of [{ id: 18 }, { head_sha: 'b'.repeat(40) }, { head_branch: 'test' },
    { path: 'other.yml' }, { status: 'queued' }, { conclusion: 'failure' }, { run_attempt: 0 }]) {
    assert.throws(() => checkAudioPagesRun({ ...run, ...fields }, 17, sha))
  }
})

test('allows platform asset fingerprints only with identical content, audio and search mapping', () => {
  const file = { bytes: 4, sha256: 'a'.repeat(64) }
  const release = (tag: string) => ({
    latestDate: '2026-12-14', studySnapshotCommit: 'f'.repeat(40), lessons: { d: { title: '題' } },
    entryPoints: ['assets/index-'+tag+'.js'], searchIndex: 'search.json', audioScopes: { archive: 'audio.json' },
    files: { 'index.html': { ...file, sha256: tag }, ['assets/index-'+tag+'.js']: file,
      ['assets/manga-thumb-book-'+tag+'.webp']: file, 'lesson.json': file, 'search.json': file, 'audio.json': file },
  })
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v))
  const local = encode(release('abcde-9Z')), ci = release('xyz_9-ab')
  assertSameAudioRelease(local, encode(ci))
  const fallback = release('abcde-9Z')
  delete fallback.files['assets/manga-thumb-book-abcde-9Z.webp']
  assertSameAudioRelease(encode(fallback), encode(ci))
  for (const diff of [{ studySnapshotCommit: 'b'.repeat(40) }, { latestDate: '2026-12-15' },
    { lessons: {} }, { audioScopes: {} }, { entryPoints: ['assets/other-xyz_9-ab.js'] },
    ...['audio.json','search.json','lesson.json','unexpected.js'].map(k => ({ files: { ...ci.files, [k]: { ...file, bytes: 8 } } }))]) {
    assert.throws(() => assertSameAudioRelease(local, encode({ ...ci, ...diff })))
  }
})
