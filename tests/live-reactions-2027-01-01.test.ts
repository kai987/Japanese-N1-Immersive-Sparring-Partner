import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2027-01-01')

test('the January 1 unit retains all 25 phone note lines in order without repeating them above the cards', () => {
  assert.equal(unit.id, '2027-01-01')
  assert.equal(unit.date, '2027-01-01')
  assert.equal(unit.title, 'ドラえもん「竜宮城の八日間」')
  assert.match(unit.description, /龙宫城的八天.*第25卷第13话/)
  assert.equal(unit.countLabel, '14 组知识点 · 27 条表达')
  assert.equal(unit.groups.flatMap(group => group.examples).length, 35)
  const lines = unit.groups.flatMap(group => {
    assert.ok(group.source && group.points.length && group.examples.length)
    assert.match(group.source.label, /写真1\.jpg/)
    assert.equal(group.source.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
    return group.source.quote.split('\n')
  })
  assert.deepEqual(lines, [
    'ついに', '中国に帰り着いた', '楽しい日々を送る', '月日が流れている',
    '冷蔵庫の中にビールが１０本もある', '昨日、ビールを１０本も飲んだ',
    '勉強すべきだ 应该，主观责任道德', '勉強したはずだ 应该，客观推测', 'あきらめるべきじゃない',
    'すっかり変わる', 'すっかり忘れる', '一見難しいようで、実は簡単だ', '一目見てわかった',
    '父親にそっくりだ', 'パイロット', '母の作った料理', 'と言っていた 转述第三人称',
    '年を取る', '近づけば近づくほど 越越句型', '耳を疑う＝驚く', '疑り深い人',
    '日本に連れていかれる', 'すばらしい思いつき＝発想', 'インスピレーション', 'ひらめき',
  ])
  const expressions = unit.groups.flatMap(group => group.entries.map(entry => entry.expression))
  assert.deepEqual(expressions, lines.flatMap(line => line.split(' ')[0].split('＝')))
})

test('the January 1 readings, explanations and examples are searchable independently of the archived note', () => {
  for (const [key, query] of [
    ['passing-days', '竜宮城の八日間'], ['passing-days', '龙宫'], ['passing-days', '浦島太郎'],
    ['quantity', '10本も'], ['quantity', 'じゅっぽん'], ['ought', '勉強したはずだ'],
    ['ought', '勉強すべきだった'], ['glance', 'いっけん'], ['glance', 'ひとめ'],
    ['relative', 'が・の交替'], ['report', '转述第三人称'], ['closer', '近づけば近づくほど'],
    ['doubt', 'うたぐりぶかいひと'], ['passive', '連れて行かれる'], ['ideas', 'ひらめき'],
  ]) {
    const group = unit.groups.find(group => group.id === 'live-2027-01-01-' + key)
    assert.ok(group && matchesLiveGroup(group, query), query)
  }
})

test('each January 1 entry and example has a stable published or queued Japanese recording', () => {
  const { entries } = collectAudio()
  const pending = JSON.parse(readFileSync(new URL('../src/data/audio-pending.json', import.meta.url), 'utf8')) as { entries: typeof entries }
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8'))
  const prefix = 'live/' + unit.id + '/'
  const expected = unit.groups.flatMap(group => [
    ...group.entries.map(entry => prefix + group.id + '/entry/' + entry.id),
    ...group.examples.map(example => prefix + group.id + '/example/' + example.id + '/0'),
  ])
  const actual = entries.flatMap(item => {
    const refs = item.references.filter(ref => ref.startsWith(prefix))
    if (refs.length && !index.clips[item.id]) {
      const queued = pending.entries.find(entry => entry.id === item.id)
      assert.equal(queued?.text, item.text)
      for (const ref of refs) assert.ok(queued?.references.includes(ref), ref)
    }
    return refs
  })
  assert.deepEqual(actual.sort(), expected.sort())
})
