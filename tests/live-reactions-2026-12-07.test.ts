import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveUnits, liveUnitFromSearch, getLiveMangaGalleries } from '../src/data/live-reaction-units.ts'
import { liveDecember7Groups } from '../src/data/live-reactions-2026-12-07.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'
import { collectAudio } from '../scripts/collect-audio.ts'
import { readFileSync } from 'node:fs'

test('December 7 retains every distinct screenshot expression, archived source and new stable identity', () => {
  const unit = liveUnitFromSearch('?live-unit=2026-12-07')
  assert.equal(unit.id, '2026-12-07')
  assert.ok(liveUnits.some(item => item.id === unit.id))
  assert.equal(unit.groups, liveDecember7Groups)
  assert.equal(unit.title, 'ドラえもん「無人島へ家出」')
  const previous = liveUnitFromSearch('?live-unit=2026-12-01')
  const galleries = getLiveMangaGalleries(unit)
  assert.equal(galleries.length, 1)
  assert.equal(galleries[0], getLiveMangaGalleries(previous)[0], 'both units reuse the exact same manga gallery')
  assert.equal(galleries[0].id, 'mujinto-e-iede')
  assert.equal(galleries[0].pages.length, 13)
  assert.notEqual(unit.groups, previous.groups)
  assert.equal(unit.groups.length, 18)
  const entries = unit.groups.flatMap(group => group.entries)
  const expected = [
  "質問に答える",
  "自分のミスに気づく",
  "広場に集まる",
  "寂しい限りです",
  "合格しない限り",
  "木曜日に限って",
  "ときに限って",
  "に限り",
  "に限って",
  "学生に限らず",
  "だけでなく、",
  "ばかりでなく、",
  "のみならず、",
  "親に見つかる",
  "警察に捕まる",
  "吊り革につかまる",
  "そろそろ行かなくちゃ",
  "行かなくてはいけない",
  "一時間も待たされた",
  "感性を磨く",
  "先生に怒られる",
  "見渡す限りの人ごみ",
  "実家でのびのびと暮らす",
  "何をしようかな",
  "コーヒーを飲もうかな",
  "おいしいコーヒーがないかな",
  "今回合格できないかな",
  "イケメンがいないかな",
  "私語を慎む",
  "よそ見をするな",
  "うとうとする",
  "よそ見運転",
  "居眠り運転",
  "飲酒運転",
  "酒気帯び運転",
  "ろくに食事もできない",
  "ろくなことはない",
  "ろくなものはひとつもないね",
  "魚がとれる",
  "飛び込み自殺",
  "突き落とし事件",
  "頭突き",
  "撃ち落とす"
]
  assert.equal(entries.length, expected.length)
  assert.deepEqual(entries.map(entry => entry.expression).sort(), expected.sort())
  assert.equal(new Set(entries.map(entry => entry.expression)).size, entries.length)
  assert.equal(unit.groups.flatMap(group => group.examples).length, 38)
  assert.deepEqual([...new Set(unit.groups.flatMap(group => group.source?.label.match(/IMG_355[56]\.webp/g) ?? []))].sort(), ['IMG_3555.webp', 'IMG_3556.webp'])
  for (const group of unit.groups) {
    assert.equal(group.source?.kind, 'note')
    assert.equal(group.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
    assert.ok(group.source?.quote && group.points.length && group.examples.length)
  }
  assert.ok(unit.groups.some(group => group.source?.quote.includes('合格しない限り 只要') && matchesLiveGroup(group, '除非合格')))
  assert.ok(unit.groups.some(group => group.source?.quote.includes('に限り＝に限って') && group.points.some(point => point.includes('偏偏'))))
  assert.ok(unit.groups.some(group => matchesLiveGroup(group, 'ろくなものはひとつもないね')))
})

test('all new live speech is either already recorded or persisted in the pending queue with its stable reference', () => {
  const plan = collectAudio()
  const pending = JSON.parse(readFileSync(new URL('../src/data/audio-pending.json', import.meta.url), 'utf8')) as { entries: typeof plan.entries; pendingClips: number }
  const index = JSON.parse(readFileSync(new URL('../src/data/audio-index.json', import.meta.url), 'utf8')) as { clips: Record<string, number> }
  const newSpeech = plan.entries.filter(entry => entry.references.some(ref => ref.startsWith('live/2026-12-07/')))
  assert.ok(newSpeech.length >= 43)
  for (const item of newSpeech) {
    if (Object.hasOwn(index.clips, item.id)) continue
    const queued = pending.entries.find(entry => entry.id === item.id)
    assert.ok(queued, item.id)
    assert.equal(queued.text, item.text)
    for (const ref of item.references.filter(ref => ref.startsWith('live/2026-12-07/'))) assert.ok(queued.references.includes(ref), ref)
  }
})
