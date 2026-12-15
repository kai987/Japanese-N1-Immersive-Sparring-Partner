import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AudioSources, HostedRecording } from '../src/lib/audioSources.ts'
import { audioLessonScope } from '../scripts/lib/audioLessonScope.ts'
import { selectedLessons, verifiedSuites } from './helpers/audioLessonScope.ts'

const [old, other, today] = ['2026-10-10', '2026-11-12', '2026-12-11']
const rows = [old, other, today].map(date => ({ date }))
const refs = (...dates: string[]) => dates.map(d => 'lesson/' + d + '/title')
const catalog = { lessonDates: [today, other, old], entries: [
  { id: 'x', references: refs(old, today) }, { id: 'y', references: refs(old, other) }, { id: 'z', references: refs(today) },
] }
const clip = (k: string): HostedRecording => ({
  provider: 'daily', path: 'japanese/' + old + '/' + k + '.mp3', duration: 1, bytes: 1234, sha256: k.repeat(64),
})
const before: AudioSources = {
  version: 1, complete: true, voice: { sampleRate: 44100 }, modelVersion: '1',
  sharedSource: { repository: 'daily', commit: '1' }, providers: { daily: 'd', r2: 'r' },
  summary: { total: 2, reused: 2, uploads: 0, savedBytes: 2468, uploadBytes: 0 },
  clips: { x: clip('a'), y: clip('b') },
}
const after: AudioSources = { ...before, clips: { ...before.clips, z: clip('c') } }
test('unchanged audio checks the new lesson only, including pure reuse with no new clips', () => {
  const plan = audioLessonScope(catalog, before, after, today)
  assert.deepEqual(plan.dates, [today])
  assert.deepEqual(plan.reusedIds, ['x'])
  assert.deepEqual(plan.changedIds, ['z'])
  assert.deepEqual(audioLessonScope(catalog, after, after, today).dates, [today])
})
test('a changed binding checks all direct consumers only', () => {
  for (const change of [{ duration: 2 }, { bytes: 2 }, { path: '2' }, { sha256: 'd'.repeat(64) }, { provider: 'r2' as const }]) {
    const update = { ...after, clips: { ...after.clips, x: { ...after.clips.x, ...change } } }
    assert.deepEqual(audioLessonScope(catalog, before, update, today).dates, [old, today])
  }
  assert.deepEqual(audioLessonScope(catalog, { ...before, clips: { x: clip('a') } }, after, today).dates, [old, other, today])
})
test('global changes, unbound or missing audio and unknown references never narrow the suite', () => {
  for (const snapshot of [before, { ...after, complete: false }, { ...after, modelVersion: '2' },
    { ...after, voice: {} }, { ...after, providers: { daily: 'new', r2: 'r' } },
    { ...after, clips: { ...after.clips, orphan: clip('d') } }]) {
    assert.equal(audioLessonScope(catalog, before, snapshot, today).mode, 'full')
  }
  for (const references of [['live/a/example'], ['lesson/2001-01-01/title'], ['bad'], []]) {
    const changed = { ...catalog, entries: [...catalog.entries.slice(0,2), { id: 'z', references }] }
    assert.equal(audioLessonScope(changed, before, after, today).mode, 'full')
  }
})
test('scope is local-worker only, hash-checked and cannot silently lose requested lessons', () => {
  const prior = process.env
  const folder = mkdtempSync(join(tmpdir(), 'lesson-scope-'))
  try {
    const file = join(folder, 'plan.json')
    const data = JSON.stringify({ ...audioLessonScope(catalog, before, after, today), inheritedSuites: ['tests/storage-scale.spec.ts', 'tests/audio.spec.ts', '**/*'] })
    writeFileSync(file, data)
    process.env = { ...prior, GITHUB_ACTIONS: 'false', N1_AUDIO_WORKER_E2E: '1', N1_AUDIO_SCOPE_FILE: file, N1_AUDIO_SCOPE_HASH: createHash('sha256').update(data).digest('hex') }
    assert.ok(!verifiedSuites(process.cwd()).some(x => x.includes('audio.spec.ts') || x.endsWith('**/*')))
    assert.deepEqual(verifiedSuites(folder), [])
    assert.deepEqual(selectedLessons(rows), [{ date: today }])
    assert.throws(() => selectedLessons(rows.slice(0,2)))
    writeFileSync(file, data + ' ')
    assert.throws(() => selectedLessons(rows))
    process.env.GITHUB_ACTIONS = 'true'
    assert.deepEqual(verifiedSuites(process.cwd()), [])
    assert.equal(selectedLessons(rows), rows)
    process.env.GITHUB_ACTIONS = 'false'
    delete process.env.N1_AUDIO_WORKER_E2E
    assert.deepEqual(verifiedSuites(process.cwd()), [])
    assert.equal(selectedLessons(rows), rows)
  } finally {
    process.env = prior
    rmSync(folder, { recursive: true, force: true })
  }
})
