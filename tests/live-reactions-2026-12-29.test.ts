import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-29')
const group = (key: string) => unit.groups.find(g => g.id === 'live-2026-12-29-' + key)!

test('Dec 29 keeps both phone notes in order with their ten shared lines transcribed once', () => {
  assert.equal(unit.id, '2026-12-29')
  assert.equal(unit.countLabel, '20 组知识点 · 46 条表达')
  assert.equal(unit.groups.flatMap(g => g.examples).length, 49)
  assert.ok(unit.manga)
  assert.equal(unit.manga, liveUnitFromSearch('?live-unit=2026-12-28').manga)
  const lines = unit.groups.flatMap(g => {
    assert.equal(g.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(g), undefined)
    assert.ok(g.source?.quote && g.examples.length && g.points.length)
    return g.source.quote.split('\n')
  })
  assert.equal(lines.length, 45)
  assert.equal(new Set(lines).size, 45)
  assert.equal(lines[0], 'わがままを言う')
  assert.equal(lines.at(-1), '勝って見せる')
  assert.deepEqual(lines.slice(18, 28), [
    '産声うぶごえ', '話し声', '怒鳴り声', '泣き声',
    '先生の声が聞こえる 听得到', '先生の声に聞こえる 听上去像', '先生の声のように聞こえる',
    '山が見える', '山に見える', '山のように見える',
  ])
  assert.equal(lines[28], '山みたいに見える')
  for (const name of ['voices', 'hear', 'see']) {
    assert.match(group(name).source!.label, /IMG_3793\.PNG.*IMG_3794\.PNG/)
  }
})

test('the lesson separates hearsay from apparent desire and perception from resemblance', () => {
  assert.match(group('sou').entries[0].meaning, /听说吃了.*看起来想吃/)
  assert.deepEqual(group('sou').examples.map(e => e.japanese.endsWith('食べたそうです。')), [true, true])
  assert.deepEqual(group('gift').entries.map(e => e.expression), ['贈り物', 'プレゼント'])
  assert.deepEqual(group('voices').entries.map(e => e.reading), ['うぶごえ', 'はなしごえ', 'どなりごえ', 'なきごえ'])
  assert.deepEqual(group('hear').entries.map(e => e.expression), ['先生の声が聞こえる', '先生の声に聞こえる', '先生の声のように聞こえる'])
  assert.deepEqual(group('see').entries.map(e => e.expression), ['山が見える', '山に見える', '山のように見える', '山みたいに見える'])
  assert.match(group('resolve').entries[0].meaning, /示范.*决心/)
})

test('every Dec 29 expression and sentence has a published recording', () => {
  const { entries } = collectAudio()
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const refs = new Set<string>()
  for (const entry of entries) {
    for (const ref of entry.references) {
      if (!ref.startsWith('live/2026-12-29/')) continue
      assert.ok(index.clips[entry.id] > 0, ref)
      refs.add(ref)
    }
  }
  assert.equal(refs.size, 96)
  for (const g of unit.groups) {
    const path = 'live/2026-12-29/' + g.id
    for (const e of g.entries) assert.ok(refs.has(path + '/entry/' + e.id))
    for (const e of g.examples) assert.ok(refs.has(path + '/example/' + e.id + '/0'))
  }
})
