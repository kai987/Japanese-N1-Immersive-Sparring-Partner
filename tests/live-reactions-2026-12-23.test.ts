import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { collectAudio } from '../scripts/collect-audio.ts'
import { getLiveMangaGalleries, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'

const unit = liveUnitFromSearch('?live-unit=2026-12-23')

test('the wedding-eve unit retains the overlapping notes and distinguishes shorthand from standard usage', () => {
  assert.equal(unit.id, '2026-12-23')
  assert.equal(unit.title, 'ドラえもん「のび太の結婚前夜」')
  assert.equal(unit.countLabel, '29 组知识点 · 74 条表达')
  const entries = unit.groups.flatMap(group => group.entries)
  assert.equal(new Set(entries.map(entry => entry.expression)).size, 74)
  assert.equal(unit.groups.flatMap(group => group.examples).length, 60)
  const labels = unit.groups.map(group => group.source?.label).join(' ')
  for (const file of ['3721', '3722', '3725', '3730']) assert.ok(labels.includes('IMG_' + file + '.PNG'))
  const quotes = unit.groups.map(group => group.source?.quote).join('\n')
  for (const line of ['ラスボス', 'シズちゃんを出来杉に取られる', 'まい＝たくない', '一日を勘違いする', '読みもしない漫画']) {
    assert.equal(quotes.split('\n').filter(text => text === line).length, 1, line)
  }
  for (const phrase of ['シズちゃんを出木杉に取られる', '日付を一日間違える', '映画を見に行く', '映画を見ていく']) {
    assert.ok(entries.some(entry => entry.expression === phrase), phrase)
  }
  for (const group of unit.groups) {
    assert.equal(group.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
  }
})

test('every wedding-eve entry and example has published or queued speech, including both uses of まい', () => {
  const { entries } = collectAudio()
  const pending = JSON.parse(readFileSync(new URL('../src/data/audio-pending.json', import.meta.url), 'utf8')) as { entries: typeof entries }
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const prefix = 'live/2026-12-23/'
  const speech = entries.filter(item => item.references.some(ref => ref.startsWith(prefix)))
  const references = speech.flatMap(item => item.references.filter(ref => ref.startsWith(prefix)))
  assert.equal(speech.find(item => item.text === 'まい')?.references.filter(ref => ref.startsWith(prefix)).length, 2)
  for (const group of unit.groups) {
    const groupPath = prefix + group.id + '/'
    for (const entry of group.entries) assert.ok(references.includes(groupPath + 'entry/' + entry.id))
    for (const example of group.examples) assert.ok(references.includes(groupPath + 'example/' + example.id + '/0'))
  }
  for (const item of speech) {
    if (index.clips[item.id] > 0) continue
    const queued = pending.entries.find(entry => entry.id === item.id)
    assert.equal(queued?.text, item.text)
    for (const ref of item.references.filter(ref => ref.startsWith(prefix))) assert.ok(queued?.references.includes(ref))
  }
})

test('wedding-eve manga preserves all 20 supplied originals in reading order', () => {
  const galleries = getLiveMangaGalleries(unit)
  assert.equal(galleries.length, 1)
  const [gallery] = galleries
  assert.equal(gallery.id, 'nobita-no-kekkon-zenya')
  const originals = [
    ['cover-zh', 'IMG_3732.JPG', 'c919849c37eee9ca413e6865ba9dc2132b89adcedd941ee94ac1c327558d226d'],
    ['page-611-zh', 'IMG_3733.JPG', '716bb69a126047e092bd70540e6e0d1e9ed9a0f0028f79f4b17a0d691811d962'],
    ['page-611-ja', 'IMG_3734.JPG', '7382abee959e0d2eeeb0759d960540c3462edaae71469580161e2b96a246a9e1'],
    ['page-612-zh', 'IMG_3735.JPG', '0744ceb6ac2005a856b15a7419bbfd36d97804986e1d14f449fd998006570694'],
    ['page-612-ja', 'IMG_3736.JPG', '1ad2abca79846c51a19b0a5b890cbcafc5ccfb7fdf6d0df7b3c54851d3a115f5'],
    ['page-613-zh', 'IMG_3737.JPG', '3b3f486ab160305f062839b726c80d93d3412cf9872ea00fcef4b4fd799b5dd6'],
    ['page-613-ja', 'IMG_3738.JPG', '415b377f96c166f69099eee1bb40926a7ea7ab60e4f13fced36e992dc98913e2'],
    ['page-614-zh', 'IMG_3741.JPG', '71e826c5f743ad67e5bdcd403728c437453225eccf8a6ad494a90445b1a12128'],
    ['page-614-ja', 'IMG_3742.JPG', '10b5c3828be6ab9ad1c86c749fea77adcfa8058c8de17a02938a7742d9be11e7'],
    ['page-615-zh', 'IMG_3743.JPG', '0fc125d613816c7085930a8754be891176596ea0daff44b965641db9d975ec6d'],
    ['page-615-ja', 'IMG_3744.JPG', '3f42be04a64d5569493b667816f6df05fe1492dd70e94cac27597e18639ad437'],
    ['page-616-ja', 'IMG_3745.JPG', '0422f2a1a4f81b7ef061295b29f441fca1612ec2f9e75587738d1cb3490cec3e'],
    ['page-617-ja', 'IMG_3746.JPG', '8c7da391dc0ea6c147d278fffec3da459e945daec7895d9a0ee10a7e5a63b9a2'],
    ['page-618-ja', 'IMG_3747.JPG', 'e575c5c57c507d6de4430719537a8869576694fbdb3132e7c5f34b4a91dd4547'],
    ['page-619-zh', 'IMG_3748.JPG', 'add576dc4b2bbe0ea5229b261ff4ff0e1f619b0b999054269a94a6c51a47d3f7'],
    ['page-619-ja', 'IMG_3749.JPG', '83b59d413bc942e8697303bd552fceae66d37a1192309d99d9299132e834fc14'],
    ['page-620-zh', 'IMG_3750.JPG', '8481e4d73d4e68b6b067b5f5efacea2eee642fe06313b9a50d5e0035e59b0900'],
    ['page-620-ja', 'IMG_3751.JPG', 'a4dc943bc8ef5248174a973fab8ff3a64d560f5e1efad277ef2a915ccbdec7bf'],
    ['page-621-zh', 'IMG_3752.JPG', 'dd37761e714ffc014bee2dc300349190148e73bada6eccbc2fa66bbdb670e104'],
    ['page-621-ja', 'IMG_3753.JPG', '3ff24dc45822cd646c8806b4bb827e8ce75f54800dca1202c47a0445c94c53dd'],
  ]
  assert.deepEqual(gallery.pages.map(page => {
    const bytes = readFileSync(new URL('../src/assets/live-manga/' + page.file, import.meta.url))
    return [page.id, page.originalFilename, createHash('sha256').update(bytes).digest('hex')]
  }), originals)
})
