import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { getLiveMangaGalleries, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-31')
const group = (key: string) => unit.groups.find(g => g.id === 'live-2026-12-31-' + key)!

test('December 31 keeps the original note date and shares only the Robinson gallery', () => {
  assert.equal(unit.id, '2026-12-31')
  assert.equal(unit.date, '2026-12-31')
  assert.match(unit.description, /【ライブ条反】26-12-30/)
  const earlier = liveUnitFromSearch('?live-unit=2026-12-29-robinson')
  const [gallery] = getLiveMangaGalleries(unit)
  assert.equal(gallery.id, 'robinson-crusoe-set')
  assert.equal(gallery.pages.length, 20)
  assert.equal(unit.manga, earlier.manga)
  assert.notEqual(unit.manga, liveUnitFromSearch('?live-unit=2026-12-29').manga)
  assert.equal(unit.countLabel, '23 组知识点 · 43 条表达')
  assert.equal(unit.groups.flatMap(g => g.examples).length, 52)
})

test('overlapping phone notes retain all 42 lines in order with the dictionary example separate', () => {
  const labels = unit.groups.map(g => g.source?.label).join(' ')
  for (let i = 1; i <= 8; i++) assert.ok(labels.includes('写真' + i + '.jpg'))
  const lines = unit.groups.flatMap(g => {
    assert.ok(g.source && g.entries.length && g.examples.length && g.points.length)
    assert.equal(g.source.readAloud, false)
    assert.equal(getVisibleLiveSource(g), undefined)
    return g === group('soaked') ? [] : g.source.quote.split('\n')
  })
  assert.deepEqual(lines, [
    '序盤戦', '中盤戦', '終盤戦', '覗き見', '別に食べたくない',
    '終わったそうだ', '終わったということだ', '終わったという', '終わったんだって', '終わったとか',
    '私に用があるとか', '生徒を親切に見守る', '解決してあげる', '会社に遅れる', 'あの子を食事に誘う', '誘いを断る',
    '自転車を漕ぐ', 'ボートを漕ぐ', '幸せになればなるほど', '希望が出てきた', '光が見えてきた',
    '小包み', 'ボートを包む', 'なんにも見えなくなる', '同じところをぐるぐる回る', '霧が晴れる',
    '子供を連れてくる', '友達を連れていく', '本物', '偽物', 'パクリ', '私がついてる', '救いの手が来る',
    'そろそろ行かなくちゃ', '大変な目にあう', '辛い目にあう', 'ろくな目にあわない', '二人になれた',
    '潰れそう', 'ずぶ濡れになる', 'びしょ濡れになる', '着替えを探してくる',
  ])
  assert.match(group('soaked').source!.label, /词典.*写真7/)
  assert.equal(group('soaked').examples[0].japanese, 'ずぶ濡れの着物。')
  assert.equal(group('soaked').examples[0].chinese, '湿透了的衣服。')
})

test('course corrections and the contrasts in the notes are visible and searchable', () => {
  for (const [key, text] of [
    ['wrap', '小包み'], ['wrap', 'こづつみ'], ['help', '温かく見守る'], ['report', '終わりそうだ'],
    ['rumor', '終わったんだって'], ['trouble', 'つらいめにあう'], ['collapse', '潰れたそうだ'],
    ['row', '鲁滨逊漂流装置'], ['row', 'ロビンソンクルーソーセット'], ['rain', 'びしょぬれになる'],
  ]) assert.ok(matchesLiveGroup(group(key), text), text)
  assert.equal(group('wrap').entries[0].expression, '小包')
})

test('all December 31 entries and examples have indexed speech with stable references', () => {
  const { entries } = collectAudio()
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8'))
  const prefix = 'live/' + unit.id + '/'
  const expected = unit.groups.flatMap(g => [
    ...g.entries.map(e => prefix + g.id + '/entry/' + e.id),
    ...g.examples.map(e => prefix + g.id + '/example/' + e.id + '/0'),
  ])
  const actual = entries.flatMap(e => {
    const refs = e.references.filter(ref => ref.startsWith(prefix))
    if (refs.length) assert.ok(index.clips[e.id] > 0, e.label)
    return refs
  })
  assert.deepEqual(actual.sort(), expected.sort())
})
