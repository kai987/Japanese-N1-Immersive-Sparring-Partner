import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember10Groups } from '../src/data/live-reactions-2026-12-10.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { collectAudio } from '../scripts/collect-audio.ts'

const date = '2026-12-10'
const expressions = ["くっきり", "しょんぼり", "命名規則", "すんなり", "ぼんやり", "今にも泣き出しそうな顔をしている", "いい体をしている", "どうする？", "どうした？", "どういうこと？", "お茶でもどう？", "宝くじに当たる", "予感が当たる", "宝くじに当たりでもしない限り", "宝くじにでも当たらない限り", "走りさえすれば、ダイエット効果がある", "先生のライブを聞きでもしない限り", "虫の知らせ", "嫌な予感がする", "音がする", "腐った味がする", "変な匂いがする", "気持ちいい香りがする", "気がする", "感じがする", "誰かが部屋に入った気配がする", "寒気がする", "吐き気がする", "まぶたがピクピクする", "ピカピカする", "前触れ", "兆し", "兆候", "呆れたもんだ", "くだらない", "つまらない", "気持ちを明るく持つ", "なんでもうまくいく", "しょぼくれていては", "不幸を呼び寄せる", "誘いを断ったようなものだ"]
const pageIds = ["yokan-cover-zh", "yokan-page-361-zh", "yokan-page-361-ja", "yokan-page-362-zh", "yokan-page-362-ja", "yokan-page-363-zh", "yokan-page-363-ja", "yokan-page-364-zh", "yokan-page-364-ja", "yokan-page-365-zh", "yokan-page-365-ja", "yokan-page-366-zh", "yokan-page-366-ja", "yokan-page-367-zh", "yokan-page-367-ja", "yokan-page-368-zh", "yokan-page-368-ja"]
const hashes: Record<string, string> = {"yokan-mushi/yokan-cover-zh.webp": "603b1400c5bc4d52b4bc923d74e42f569d520e3a17714745675d588777746026", "yokan-mushi/yokan-page-361-zh.webp": "fdb6c01ef2daa4cfb59b881033ca3bb4a7f80fdf71cbbdf4a47fe89979cf4a4e", "yokan-mushi/yokan-page-361-ja.webp": "b3dac13e8953085ca41fa70225e557d465636f200c94d5e32327bcd30afc0064", "yokan-mushi/yokan-page-362-zh.webp": "6f4ddc4c2bce2bb55b270315ff01dfeb616320d02a7d3b0513873f69e4d5af7b", "yokan-mushi/yokan-page-362-ja.webp": "e67871b77bc32675dca493bef71b30cfae5259818bbc5307e5ae9e19e7424d0e", "yokan-mushi/yokan-page-363-zh.webp": "7d334da71b89976969bc2c2f20c20a63d5859c7939a7e84464b1d6136c596feb", "yokan-mushi/yokan-page-363-ja.webp": "14ab9da91b7c54b5f0cf9748f9ad059bc497bf1e51a48e08a539d62d78fd09ac", "yokan-mushi/yokan-page-364-zh.webp": "11527b06e39a4a2073a7a4912bb3e5231242efcf38f4b6aed4eaad360083e428", "yokan-mushi/yokan-page-364-ja.webp": "b18e8545fcf9cea589de6230f326aa5e74e0392487a8bc59e87e20397fce80d7", "yokan-mushi/yokan-page-365-zh.webp": "48fad838dde535d0daf37ada0bb05708b2c98bd6718176b9bbc816ef2482a48d", "yokan-mushi/yokan-page-365-ja.webp": "44056eea31aaa90b67b37ba5cad9c8099c1e817f56dff4fd574cc6139bdf6ae3", "yokan-mushi/yokan-page-366-zh.webp": "8a457a20d8cdd39965dd53aa923675c0ad6192228fa76869067b11bfc93b5536", "yokan-mushi/yokan-page-366-ja.webp": "c37538eadb76495705bab8930e05d2853e97546380fd521d00e377b881f432b9", "yokan-mushi/yokan-page-367-zh.webp": "74121fa74dcd8841a91a8a104bb3f893d1b50b8ae10c6195e8fe7044d68d96fd", "yokan-mushi/yokan-page-367-ja.webp": "53ec8127ef04c86895da760e72c35102a27a7bd67c686845569b53e9f0df03e1", "yokan-mushi/yokan-page-368-zh.webp": "92a378c1c39a74891197e23b1348edb673e8794e74beea20c5dbea8f6774cbde", "yokan-mushi/yokan-page-368-ja.webp": "3cfbfe5118ad17caeca2f629157b3e6ae5cd33c94f80acbbc2d621945386c44b"}

test('December 10 is distinct from the previous unit and preserves each screenshot expression once', () => {
  const unit = liveUnitFromSearch('?live-unit='+date)
  const previous = liveUnitFromSearch('?live-unit=2026-12-09')
  assert.equal(unit.id,date)
  assert.equal(unit.title,'ドラえもん「よかん虫」')
  assert.ok(liveUnits.indexOf(unit)<liveUnits.indexOf(previous))
  assert.equal(unit.groups,liveDecember10Groups)
  assert.equal(unit.groups.length,19)
  assert.deepEqual(unit.groups.flatMap(group=>group.entries.map(entry=>entry.expression)),expressions)
  assert.equal(new Set(expressions).size,41)
  assert.equal(unit.groups.flatMap(group=>group.examples).length,42)
  assert.equal(unit.countLabel,'19 组知识点 · 41 条表达')
  for(const group of unit.groups){
    assert.equal(group.source?.kind,'note')
    assert.equal(group.source?.readAloud,false)
    assert.equal(getVisibleLiveSource(group),undefined)
    assert.ok(group.source?.quote && group.points.length && group.examples.length)
  }
  assert.equal(getLiveMangaGalleries(previous)[0].id,'mujinto-e-iede')
})

test('the 17 bilingual gallery originals are complete, in order and byte-for-byte identical', () => {
  const [gallery]=getLiveMangaGalleries(liveUnitFromSearch('?live-unit='+date))
  assert.equal(gallery.id,'yokan-mushi')
  assert.deepEqual(gallery.pages.map(page=>page.id),pageIds)
  for(const page of gallery.pages){
    const bytes=readFileSync(new URL('../src/assets/live-manga/'+page.file,import.meta.url))
    assert.equal(bytes.subarray(0,4).toString(),'RIFF')
    assert.equal(bytes.subarray(8,12).toString(),'WEBP')
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hashes[page.file])
  }
})

test('December 10 audio uses a verified clip or is present in the pending queue', () => {
  const plan=collectAudio()
  const pending=JSON.parse(readFileSync(new URL('../src/data/audio-pending.json',import.meta.url),'utf8')) as {entries:typeof plan.entries}
  const index=JSON.parse(readFileSync(new URL('../src/data/audio-index.json',import.meta.url),'utf8')) as {clips:Record<string,number>}
  const speech=plan.entries.filter(item=>item.references.some(ref=>ref.startsWith('live/'+date+'/')))
  assert.ok(speech.length>=41)
  for(const item of speech){
    if(Object.hasOwn(index.clips,item.id))continue
    const queued=pending.entries.find(entry=>entry.id===item.id)
    assert.ok(queued,item.id)
    assert.equal(queued.text,item.text)
    for(const ref of item.references.filter(ref=>ref.startsWith('live/'+date+'/')))assert.ok(queued.references.includes(ref),ref)
  }
})
