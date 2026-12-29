import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-29-robinson')
const morning = liveUnitFromSearch('?live-unit=2026-12-29')
const group = (key: string) => unit.groups.find(g => g.id === 'live-2026-12-29-robinson-' + key)!

test('the afternoon Robinson session has its own link, study IDs and story on the same date', () => {
  assert.equal(unit.id, '2026-12-29-robinson')
  assert.equal(unit.date, '2026-12-29')
  assert.equal(unit.title, 'ドラえもん「ロビンソンクルーソーセット」')
  assert.match(unit.description, /第39卷第18话/)
  assert.equal(morning.date, unit.date)
  assert.equal(morning.id, '2026-12-29')
  assert.match(morning.title, /のび太の結婚前夜/)
  assert.ok(morning.manga)
  assert.notEqual(unit.manga, morning.manga)
  assert.equal(unit.countLabel, '24 组知识点 · 61 条表达')
  assert.equal(unit.groups.flatMap(g => g.examples).length, 57)
  assert.ok(matchesLiveGroup(group('two'), 'ロビンソンクルーソーセット'))
  assert.ok(matchesLiveGroup(group('two'), '鲁滨逊漂流套装'))
})

test('the three screenshots yield 60 distinct lines and preserve the five-line overlap only once', () => {
  const lines = unit.groups.flatMap(g => {
    assert.ok(g.source?.quote && g.points.length && g.examples.length)
    assert.equal(g.source.readAloud, false)
    assert.equal(getVisibleLiveSource(g), undefined)
    return g.source.quote.split('\n')
  })
  assert.equal(lines.length, 60)
  assert.equal(new Set(lines).size, 60)
  assert.equal(lines[0], '施錠せじょう')
  assert.equal(lines.at(-1), 'あいつの手にかかる')
  assert.deepEqual(lines.slice(34, 39), ['ミスマッチ', 'マッチングアプリ', '合コン', '見合い大会', 'スリルを味わう'])
  assert.match(group('lock').source!.label, /IMG_3802.PNG/)
  for (const key of ['meet', 'thrill']) assert.match(group(key).source!.label, /IMG_3800.PNG.*IMG_3803.PNG/)
  assert.ok(lines.includes('ガールバー'))
  assert.equal(group('loanwords').entries[1].expression, 'ガールズバー')
  assert.deepEqual(group('sound').entries.map(e => e.reading), ['おぼえる', 'おぼれる', 'こぼれる'])
  assert.deepEqual(group('halfway').entries.map(e => e.expression), ['溺れかける', '腐りかけたいちご', '食べかけのケーキ', '死にかけた犬'])
})

test('Robinson speech is available in the published index for each expression and example', () => {
  const { entries } = collectAudio()
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const prefix = 'live/' + unit.id + '/'
  const refs = new Set<string>()
  for (const entry of entries) {
    for (const ref of entry.references) {
      if (!ref.startsWith(prefix)) continue
      assert.ok(index.clips[entry.id] > 0, ref)
      refs.add(ref)
    }
  }
  assert.equal(refs.size, 118)
  for (const g of unit.groups) {
    const path = prefix + g.id
    for (const e of g.entries) assert.ok(refs.has(path + '/entry/' + e.id))
    for (const e of g.examples) assert.ok(refs.has(path + '/example/' + e.id + '/0'))
  }
})
