import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember8Groups } from '../src/data/live-reactions-2026-12-08.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { collectAudio } from '../scripts/collect-audio.ts'

test('December 8 registers a distinct, complete, deduplicated note unit', () => {
  const unit = liveUnitFromSearch('?live-unit=2026-12-08')
  assert.equal(unit.id, '2026-12-08')
  assert.equal(unit.groups, liveDecember8Groups)
  assert.equal(unit.title, 'ドラえもん「無人島へ家出」')
  assert.ok(liveUnits.findIndex(item => item.id === unit.id) < liveUnits.findIndex(item => item.id === '2026-12-07'))
  assert.equal(getLiveMangaGalleries(unit)[0], getLiveMangaGalleries(liveUnitFromSearch('?live-unit=2026-12-07'))[0])
  assert.equal(unit.groups.length, 21)
  const entries = unit.groups.flatMap(group => group.entries)
  assert.deepEqual(entries.map(entry => entry.expression).sort(), ["進学に悩む","道に迷う","友人を殴る","友人を慰める","弄ぶ","導く","偏る","陥れる","しばしば","しばしばしばる","生活が潤う","学校に通う","なんの用がある","ほろ酔い","一族が滅びる","一族を皆殺しにする","子供を亡くす","サボテンが枯れる","サボテンを枯らす","手品","直しようがない","聞きようがない","食べようがない","しょうがない","てもしょうがない","ても始まらない","今更勉強したってしょうがない","ても＝たって","頑張ったって間に合わない","子供だってわかる","ヤシの木を揺する","健康を脅かす","お金もないし","商売道具","弱音を吐く","弱気を出す","かたい決心で申し込んだ","のどがかわく","穴を掘る","水が湧く","あの人がいなくちゃ生きていけないかもね","酸っぱい","しょっぱい","辛い","苦い","甘い","飲み水","淡水魚","忘れちゃう","死んじゃう","飲んじゃう"].sort())
  assert.equal(new Set(entries.map(entry => entry.expression)).size, 51)
  assert.equal(unit.groups.flatMap(group => group.examples).length, 39)
  for (const group of unit.groups) {
    assert.equal(group.source?.kind, 'note')
    assert.equal(group.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
    assert.ok(group.source?.quote && group.points.length && group.examples.length)
  }
})

test('December 8 new speech has recorded audio or a persisted pending reference', () => {
  const plan = collectAudio()
  const pending = JSON.parse(readFileSync(new URL('../src/data/audio-pending.json', import.meta.url), 'utf8')) as { entries: typeof plan.entries }
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const speech = plan.entries.filter(entry => entry.references.some(ref => ref.startsWith('live/2026-12-08/')))
  assert.ok(speech.length >= 51)
  for (const item of speech) {
    if (Object.hasOwn(index.clips, item.id)) continue
    const queued = pending.entries.find(entry => entry.id === item.id)
    assert.ok(queued, item.id)
    assert.equal(queued.text, item.text)
    for (const ref of item.references.filter(ref => ref.startsWith('live/2026-12-08/'))) assert.ok(queued.references.includes(ref), ref)
  }
})
