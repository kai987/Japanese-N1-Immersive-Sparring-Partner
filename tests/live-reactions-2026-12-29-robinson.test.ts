import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { getLiveMangaGalleries, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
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
  assert.ok(matchesLiveGroup(group('two'), '鲁滨逊漂流装置'))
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

test('the Robinson gallery keeps the cover, Japanese opening and nine bilingual pairs in reading order', () => {
  const galleries = getLiveMangaGalleries(unit)
  assert.equal(galleries.length, 1)
  const [gallery] = galleries
  assert.equal(gallery.id, 'robinson-crusoe-set')
  const originals = [
    ['cover-zh', 'IMG_3824.JPG', '455550074fa2c139e22bf7a62555a3e3e07ec39fdfebbd13a2df563c5bbbe3cf'],
    ['opening-ja', 'IMG_3825.JPG', '131f87ab5c40cbd11642d1b08c7854f37a389bd0b58437bcb95ed4f6f1efa609'],
    ['page-340-zh', 'IMG_3826.JPG', 'a2b10c174bace8f79d02b76747962214e437f080010c90b74625506904b7d1a4'],
    ['page-340-ja', 'IMG_3827.JPG', '510a871f4036aa4059240f7bee30d7d22bcd84e1cdd97fc294be7369b7ad6382'],
    ['page-341-zh', 'IMG_3828.JPG', '01104c2d14c5e3db1207d49406c2a26a5b9dd6b7c43028837dc33b69d7036970'],
    ['page-341-ja', 'IMG_3829.JPG', 'a92f08529e33fe07137e52c5ba0d046ce537a4c0822ff756dacb38cf41762093'],
    ['page-342-zh', 'IMG_3830.JPG', 'b5006e238e9cd01d7e01ccf46d2a9cfe39fc0168a7cc868814cb4d449f729ad8'],
    ['page-342-ja', 'IMG_3831.JPG', 'a8c0dcc4f64684f173af5e9e685292a10b10c785a19918c388cfe90eee3d3a30'],
    ['page-343-zh', 'IMG_3832.JPG', '09f2a8b826465d8835ca8ffb4f6739baa8dd49c3f5c7f547a87e954638705c41'],
    ['page-343-ja', 'IMG_3833.JPG', '199624455e7c0c8231fb4b8ea7c6d44812e5650f9d57543838da4bddfdc10e01'],
    ['page-344-zh', 'IMG_3834.JPG', '106dfab31e61fcd014361f3afee4617f0b791b9878fa32a7abf664d89580746a'],
    ['page-344-ja', 'IMG_3835.JPG', '87d03ab65c2a82b17a9a72ef07f6b28914dd2f1f4cea08bbd6bd37f1c254598b'],
    ['page-345-zh', 'IMG_3836.JPG', '17a44fbbe007431db657d3551d1e1fc7db785738219fbcb4444f13de012bef21'],
    ['page-345-ja', 'IMG_3837.JPG', 'fcac3f5dda4d8183ef697a559f9fc0e4cbd3178e58a17e99bd9dd9503a986ead'],
    ['page-346-zh', 'IMG_3838.JPG', 'a44cee85d0ea6ca1e6a3d348079541b48531265cd58c2f10c4d0f2d37fcc7d9b'],
    ['page-346-ja', 'IMG_3839.JPG', '7886c594020bdd0bd49596ff164195495def2dcb8888ae046bd2906262280ea5'],
    ['page-347-zh', 'IMG_3840.JPG', 'f55aecd03bd4afce3e6847cd3ae4ec10e306f2c6078144fe40c94c1aa91bae67'],
    ['page-347-ja', 'IMG_3841.JPG', '32d17d38d36297bf5f4a24911b31738def17f3022038b6bb340460dc112b54ab'],
    ['page-348-zh', 'IMG_3842.JPG', '773b77d431ef512d37135e0bdd2a80f8c0b3b317727237b214a43a6ae2b9f1de'],
    ['page-348-ja', 'IMG_3843.JPG', '9c58659853ae4769fef7290a709c0628ddf294aa85ff7fb50595285dec4f869c'],
  ]
  assert.deepEqual(gallery.pages.map(page => {
    const bytes = readFileSync(new URL('../src/assets/live-manga/' + page.file, import.meta.url))
    return [page.id, page.originalFilename, createHash('sha256').update(bytes).digest('hex')]
  }), originals)
})
