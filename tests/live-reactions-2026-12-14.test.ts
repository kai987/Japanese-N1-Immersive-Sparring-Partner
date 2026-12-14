import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember14Groups } from '../src/data/live-reactions-2026-12-14.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { collectAudio } from '../scripts/collect-audio.ts'
const date = '2026-12-14'
const expressions = ["私を巻き添えにする","大学を出る","電車を降りる","故郷","故郷を離れる","怒る顔もかわいらしい","水害を防ぐ工夫をする","敵を欺く","友人を食事に誘う","誘いを断る","誘いに乗る","イケメン","かっこいい","恋人を探す","恋人探しサイト","衛星で探る","ミスマッチ","地球の周りを回る","地球の周りを漂う","細分化する","私のせいにしないでよ","準備バッチリ","相手に迷惑をかける","こっちが迷惑している","疑われて迷惑している","そんな店、二度と行くもんか","証拠を見せろ","～というのは","～ってのは","一度","一旦","ちょっと様子を見てくる","相手の様子を探る","子供を学校に行かせる","調子に乗る","そそっかしいんだから","冷蔵庫にはアイスがたくさん入っている","どうもさっきからぼくのまわりを虫みたいなものがとびまわってるような気が……","写真はとった？","バッチリさ！","あそこを通る子どもがみんなうたがわれてめいわくしてるんだ、やめろよな。","なんだと、ぼくがそんなくだらないひきょうないたずらをするもんか。","こんどやったらあのおばさんに写真を見せるから。","べつにのぞき見して悪いことしようというんじゃないんだ。","友だちを親切に見守っていてあげて、こまったときには助けようというんだ。"]

test('December 14 registers the confirmed story, distinct expressions, and original screenshot provenance', () => {
  const unit=liveUnitFromSearch('?live-unit='+date)
  const previous=liveUnitFromSearch('?live-unit=2026-12-13')
  assert.equal(unit.id,date)
  assert.equal(unit.title,'ドラえもん「スパイ衛星でさぐれ」')
  assert.equal(unit.groups,liveDecember14Groups)
  assert.ok(liveUnits.indexOf(unit)<liveUnits.indexOf(previous))
  assert.equal(unit.groups.length,27)
  assert.equal(unit.countLabel,'27 组知识点 · 45 条表达')
  assert.deepEqual(unit.groups.flatMap(g=>g.entries.map(e=>e.expression)),expressions)
  assert.equal(new Set(expressions).size,45)
  assert.equal(unit.groups.flatMap(g=>g.examples).length,46)
  assert.equal(expressions[0],'私を巻き添えにする')
  const prior=new Set(previous.groups.flatMap(g=>g.entries.map(e=>e.expression)))
  assert.ok(expressions.every(e=>!prior.has(e)))
  assert.ok(!expressions.includes('つまらない')&&!expressions.includes('くだらない'))
  const quotes=unit.groups.map(g=>g.source?.quote??'').join('\\n')
  for(const prompt of ['進学で故郷をハナレル','オコル顔もかわいらしい','水害をフセグ工夫をする','友人をサソウ','敵をアザムク']) assert.ok(quotes.includes(prompt),prompt)
  assert.equal(unit.groups.filter(g=>g.source?.kind==='manga').length,4)
  assert.deepEqual(getLiveMangaGalleries(unit),[])
  for(const group of unit.groups){
    assert.equal(group.source?.readAloud,false)
    assert.equal(getVisibleLiveSource(group),undefined)
    assert.ok(group.source?.quote&&group.points.length&&group.examples.length)
  }
})

test('December 14 has verified audio or exact references in the existing pending queue', () => {
  const plan=collectAudio()
  const pending=JSON.parse(readFileSync(new URL('../src/data/audio-pending.json',import.meta.url),'utf8')) as {entries:typeof plan.entries}
  const index=JSON.parse(readFileSync(new URL('../src/data/audio-index.json',import.meta.url),'utf8')) as {clips:Record<string,number>}
  const speech=plan.entries.filter(item=>item.references.some(ref=>ref.startsWith('live/'+date+'/')))
  assert.ok(speech.length>=45)
  for(const item of speech){
    if(Object.hasOwn(index.clips,item.id))continue
    const queued=pending.entries.find(entry=>entry.id===item.id)
    assert.ok(queued,item.id)
    assert.equal(queued.text,item.text)
    for(const ref of item.references.filter(ref=>ref.startsWith('live/'+date+'/')))assert.ok(queued.references.includes(ref),ref)
  }
})
