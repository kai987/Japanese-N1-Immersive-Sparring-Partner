import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember13Groups } from '../src/data/live-reactions-2026-12-13.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { collectAudio } from '../scripts/collect-audio.ts'

const date = '2026-12-13'
const expressions = ["この間","こないだ","返さなくちゃ","～ながらも","狭いながらもかわいい我が家","残念ながら","美人ながら","Aになりながら","Aと知りながら","Aと思いながら","Aと知りつつ","～と思った","～とは思わなかった","話がうますぎる","ろくなことはない","ろくでもないことが起きそう","おデキを潰す","役割を果たす","目的を果たす","エネルギーを使い果たす","はたして帰りつけるだろうか","頂上に辿り着く","余計なことを考える","どしゃぶり","土砂崩れ","大雨","小雨","夕立に遭う","何をしようと","何を食べようが","巻き添えを食う"]

test('December 13 preserves all distinct phone notes and the final user supplement', () => {
  const unit = liveUnitFromSearch('?live-unit='+date)
  assert.equal(unit.id,date)
  assert.equal(unit.groups,liveDecember13Groups)
  assert.ok(liveUnits.indexOf(unit)<liveUnits.indexOf(liveUnitFromSearch('?live-unit=2026-12-11')))
  assert.equal(unit.groups.length,15)
  assert.deepEqual(unit.groups.flatMap(g=>g.entries.map(e=>e.expression)),expressions)
  assert.equal(new Set(expressions).size,31)
  assert.equal(unit.countLabel,'15 组知识点 · 31 条表达')
  assert.equal(unit.groups.at(-1)?.entries[0].expression,'巻き添えを食う')
  assert.ok(unit.groups.find(g=>g.id.endsWith('-arrival'))?.source?.quote.includes('頂上に辿り着ける'))
  assert.ok(unit.groups.find(g=>g.id.endsWith('-question'))?.source?.quote.includes('はたして～だろうか'))
  assert.deepEqual(getLiveMangaGalleries(unit),[])
  for(const group of unit.groups){
    assert.equal(group.source?.kind,'note')
    assert.equal(group.source?.readAloud,false)
    assert.equal(getVisibleLiveSource(group),undefined)
    assert.ok(group.source?.quote && group.points.length && group.examples.length)
  }
})

test('December 13 audio uses an existing verified clip or retains exact pending references', () => {
  const plan=collectAudio()
  const pending=JSON.parse(readFileSync(new URL('../src/data/audio-pending.json',import.meta.url),'utf8')) as {entries:typeof plan.entries}
  const index=JSON.parse(readFileSync(new URL('../src/data/audio-index.json',import.meta.url),'utf8')) as {clips:Record<string,number>}
  const speech=plan.entries.filter(item=>item.references.some(ref=>ref.startsWith('live/'+date+'/')))
  assert.ok(speech.length>=31)
  for(const item of speech){
    if(Object.hasOwn(index.clips,item.id))continue
    const queued=pending.entries.find(entry=>entry.id===item.id)
    assert.ok(queued,item.id)
    assert.equal(queued.text,item.text)
    for(const ref of item.references.filter(ref=>ref.startsWith('live/'+date+'/')))assert.ok(queued.references.includes(ref),ref)
  }
})
