import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { getLiveMangaGalleries, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-31-afternoon')
const group = (key: string) => unit.groups.find(g => g.id === 'live-2026-12-31-afternoon-' + key)!

test('the afternoon session has its own URL and shares the gallery without replacing the earlier note', () => {
  const earlier = liveUnitFromSearch('?live-unit=2026-12-31')
  assert.equal(unit.id, '2026-12-31-afternoon')
  assert.equal(unit.date, '2026-12-31')
  assert.equal(earlier.date, unit.date)
  assert.match(unit.title, /^【午後】/)
  assert.match(unit.description, /【ライブ条反】26-12-31/)
  assert.match(earlier.description, /【ライブ条反】26-12-30/)
  assert.equal(unit.manga, earlier.manga)
  const [gallery] = getLiveMangaGalleries(unit)
  assert.equal(gallery.id, 'robinson-crusoe-set')
  assert.equal(gallery.pages.length, 20)
  assert.equal(unit.countLabel, '36 组知识点 · 79 条表达')
  assert.equal(unit.groups.flatMap(g => g.examples).length, 80)
})

test('the three photos retain 74 source lines in order, counting each two-line overlap once', () => {
  assert.match(group('effort').source!.label, /写真1.*写真2/)
  assert.match(group('twist').source!.label, /写真2.*写真3/)
  const lines = unit.groups.flatMap(g => {
    assert.ok(g.source && g.entries.length && g.examples.length && g.points.length)
    assert.equal(g.source.readAloud, false)
    assert.equal(getVisibleLiveSource(g), undefined)
    return g.source.quote.split('\n')
  })
  assert.deepEqual(lines, [
    'ある人', 'ある場所', '卑近＝わかりやすい', '催し＝イベント', '寒気がする',
    '吐き気がする', '吐き気を催す', '葉っぱが生える', '大雨', '小降り',
    '小雨こさめ', '雨が降ったり止んだり', 'あの子がついてくる', '頼もしい', '頼りになる先生',
    '頼りにならないやつ', '親を頼りにする', '雨が降り続く', '食べ始める', '食べ続ける',
    '食べ終わる', 'メガネをかける', 'メガネを外す', '外れる', '励む',
    '励ます', '揉む', '揉める', '揉め事＝トラブル', '教育に携わる',
    '財布を携える', '試験を受ける', '受験', '受験生', '受験勉強',
    '受験番号', '受験票', '試験会場', '試験に受かる', '東大に受かる',
    '山が見える', '山に見える', '山のように見える', 'つまり～ということだ', 'つまり～わけだ',
    'うわさをばらまく', '金をばらまく', '指先がふやける', 'いざとなると', 'いざ不合格となると',
    'なに、この展開', 'なにもかも', 'ことごとく', 'いつまでも', 'うまくできた',
    'うまくいく＝順調', '最近うまくいかなかったね', '最近ついてないね', 'いつまでもこうしていたい', 'うちに 趁着，随着',
    '暗くならないうちに', '温かいうちにお飲みください', '練習しているうちに', '飼っているうちに家族の一員になった', '現実を受け止める',
    'ボロを出す', 'ボロが出る', '災難が訪れる', 'チャンスが訪れる', '喜ばす＝喜ばせる',
    '喜ばしといて', '思いがけない収穫だね', 'バカにする 瞧不起，耍弄', '日帰り旅行',
  ])
})

test('the afternoon contrasts and expanded shorthand can be found on study cards', () => {
  for (const [key, text] of [
    ['sensations', 'さむけがする'], ['rain', 'こさめ'], ['engagement', 'さいふをたずさえる'],
    ['exam-day', '受験票'], ['mountain', '山に見える'], ['conclusion', 'つまり～わけだ'],
    ['moment', '鲁滨逊漂流装置'], ['moment', 'ロビンソンクルーソーセット'], ['gradual', '飼っているうちに'],
    ['window', '趁着'], ['slip', 'ぼろが出ないうちに'], ['delight', '喜ばしておいて'], ['mock', '耍弄'],
  ]) assert.ok(matchesLiveGroup(group(key), text), text)
})

test('all December 31 afternoon entries and examples have indexed speech with stable references', () => {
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
