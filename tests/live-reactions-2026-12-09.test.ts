import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember9Groups } from '../src/data/live-reactions-2026-12-09.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { collectAudio } from '../scripts/collect-audio.ts'

test('December 9 follows December 8 and preserves all distinct new screenshot expressions', () => {
  const unit = liveUnitFromSearch('?live-unit=2026-12-09')
  const previous = liveUnitFromSearch('?live-unit=2026-12-08')
  assert.equal(unit.id, '2026-12-09')
  assert.equal(previous.id, '2026-12-08')
  assert.equal(unit.groups, liveDecember9Groups)
  assert.ok(liveUnits.indexOf(unit) < liveUnits.indexOf(previous))
  assert.equal(unit.title, previous.title)
  assert.equal(getLiveMangaGalleries(unit)[0], getLiveMangaGalleries(previous)[0])
  assert.equal(unit.groups.length, 23)
  const entries = unit.groups.flatMap(group => group.entries)
  assert.deepEqual(entries.map(entry => entry.expression).sort(), ["自ら命を絶つ","三年たつ","三年かかる","並びに","および","製造および自動化","皮ふ科","油断一秒、怪我一生","後顧の憂いを絶つ","本並びに雑誌はこちらです","体が硬いと怪我をしやすい","店を構える","二度と再び会わない","心の準備","心構え","再び会わない","変わってる者","変わり者","変人","～ばいい","食べればいいんじゃん","車を買いたいなら、自分で買えばいい","行きたいなら、一人で行けばいい","そんなに日本が好きなら、日本で生活すればいいじゃん","受験勉強はこれでばっちり","踏み込む","駆け込む","めり込む","なんとか合格する","なんとか合格した","すんなり合格した","なんとか暮らしている","助けに来てくれる","合格できるんじゃないかな","つい","ついに合格しなかった","最近どうしているかな","いったいどうなってるんだ","いったいどういうことだ","勉強の役に立つ","勉強に役立つ","今頃気づいた？","聞かなかったことにしてくれる？","聞かなかったことにしてあげる","元通りになる","まだ起きている","ここにいたか","さっさと歩け"].sort())
  assert.equal(new Set(entries.map(entry => entry.expression)).size, 48)
  const prior = new Set(previous.groups.flatMap(group => group.entries.map(entry => entry.expression)))
  assert.equal(previous.groups.flatMap(group => group.entries).length, 51)
  assert.ok(entries.every(entry => !prior.has(entry.expression)))
  for (const expression of ["飲み水","淡水魚","忘れちゃう","死んじゃう","飲んじゃう"]) assert.ok(prior.has(expression))
  assert.equal(unit.groups[0].entries[0].expression, '自ら命を絶つ')
  assert.equal(unit.groups.at(-1)?.entries.at(-1)?.expression, 'さっさと歩け')
  assert.equal(unit.groups.flatMap(group => group.examples).length, 54)
  const quiz = unit.groups.find(group => group.id.endsWith('-kanji-quiz'))!
  assert.deepEqual(quiz.entries.map(entry => entry.expression), ["後顧の憂いを絶つ","本並びに雑誌はこちらです","体が硬いと怪我をしやすい","店を構える","二度と再び会わない"])
  assert.ok(quiz.source?.quote.includes('後顧のウレイを絶つ → 憂い'))
  assert.ok(quiz.source?.quote.includes('二度とフタタビ会わない → 再び'))
  const photos = [...new Set(unit.groups.flatMap(group => group.source?.label.match(/IMG_\d+\(1\)\.webp/g) ?? []))].sort()
  assert.deepEqual(photos, ["IMG_3573(1).webp","IMG_3574(1).webp","IMG_3575(1).webp","IMG_3576(1).webp","IMG_3577(1).webp","IMG_3579(1).webp","IMG_3580(1).webp","IMG_3581(1).webp","IMG_3582(1).webp"])
  for (const group of unit.groups) {
    assert.equal(group.source?.kind, 'note')
    assert.equal(group.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
    assert.ok(group.source?.quote && group.points.length && group.examples.length)
  }
})

test('December 9 speech reuses verified clips or adds every missing reference to the existing queue', () => {
  const plan = collectAudio()
  const pending = JSON.parse(readFileSync(new URL('../src/data/audio-pending.json', import.meta.url), 'utf8')) as { entries: typeof plan.entries }
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const speech = plan.entries.filter(entry => entry.references.some(ref => ref.startsWith('live/2026-12-09/')))
  assert.ok(speech.length >= 48)
  for (const item of speech) {
    if (Object.hasOwn(index.clips, item.id)) continue
    const queued = pending.entries.find(entry => entry.id === item.id)
    assert.ok(queued, item.id)
    assert.equal(queued.text, item.text)
    for (const ref of item.references.filter(ref => ref.startsWith('live/2026-12-09/'))) assert.ok(queued.references.includes(ref), ref)
  }
})
