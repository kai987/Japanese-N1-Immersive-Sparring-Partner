import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-28')
const previous = liveUnitFromSearch('?live-unit=2026-12-23')
const prefix = 'live-2026-12-28-'
const group = (name: string) => unit.groups.find(g => g.id === prefix + name)!

test('Dec 28 joins six screenshots without repeating the transcript or duplicating the Dec 23 gallery', () => {
  assert.equal(unit.id, '2026-12-28')
  assert.equal(unit.countLabel, '32 组知识点 · 77 条表达')
  assert.ok(unit.manga)
  assert.equal(unit.manga, previous.manga)
  assert.equal(unit.groups.flatMap(g => g.examples).length, 70)
  const labels = unit.groups.map(g => g.source?.label).join(' ')
  for (const n of [3765, 3777, 3778, 3779, 3780, 3781]) assert.ok(labels.includes('IMG_' + n + '.PNG'))
  for (const g of unit.groups) {
    assert.ok(g.source?.quote && g.points.length && g.examples.length)
    assert.equal(g.source.readAloud, false)
    assert.equal(getVisibleLiveSource(g), undefined)
  }
  const expressions = unit.groups.flatMap(g => g.entries.map(e => e.expression))
  assert.equal(new Set(expressions).size, 77)
  for (const term of ['消えていった', '子供に廊下を走らせる', '幸せにしてあげてくれる', 'ひょっとしたら',
    '浮かぬ顔をしている', 'しゃべらずにいられなくなる', '自分まで殴る', '逐次通訳', '同時通訳', '結納金']) {
    assert.ok(expressions.includes(term), term)
  }
  assert.ok(group('stem').source?.quote.includes('走りしない人×'))
  assert.ok(!expressions.includes('走りしない人'))
  assert.match(group('cause').points.join(''), /路径/)
})

test('the listening transcript keeps all response choices and separates the written key from the inferred answer', () => {
  for (const name of ['transfer', 'gym', 'schedule', 'project']) {
    const g = group(name)
    assert.equal(g.examples.length, 3)
    for (const [i, mark] of ['①', '②', '③'].entries()) {
      assert.ok(g.source?.quote.includes(mark + g.examples[i].japanese.replace(/。$/, '')))
      assert.ok(g.examples[i].chinese.startsWith(mark))
    }
  }
  assert.match(group('transfer').source!.quote, /営業部に移動/)
  assert.match(group('transfer').entries[0].expression, /営業部に異動/)
  assert.match(group('transfer').points[0], /推断选①/)
  assert.match(group('gym').source!.quote, /5番\s+正解：1/)
  assert.match(group('schedule').source!.quote, /6番\s+正解：1/)
  assert.match(group('schedule').points[0], /截图标①，按题干语义应选②/)
  assert.match(group('project').source!.quote, /7番\s+正解：3/)
})

test('all Dec 28 entries and listening sentences have published recordings', () => {
  const { entries } = collectAudio()
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const refs = new Set<string>()
  for (const entry of entries) {
    for (const ref of entry.references) {
      if (!ref.startsWith('live/2026-12-28/')) continue
      assert.ok(index.clips[entry.id] > 0, ref)
      refs.add(ref)
    }
  }
  assert.equal(refs.size, 150)
  for (const g of unit.groups) {
    const path = 'live/2026-12-28/' + g.id
    for (const e of g.entries) assert.ok(refs.has(path + '/entry/' + e.id))
    for (const e of g.examples) assert.ok(refs.has(path + '/example/' + e.id + '/0'))
  }
})
