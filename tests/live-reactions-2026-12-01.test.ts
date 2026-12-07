import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getLiveMangaGalleries, liveUnits, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'
import { liveDecember1Groups } from '../src/data/live-reactions-2026-12-01.ts'
import { getVisibleLiveSource } from '../src/lib/liveSourcePresentation.ts'
import { liveGroupSearchFields } from '../src/lib/liveReactions.ts'

test('December 1 notes retain all deduplicated study cards and 15 screenshot references without duplicate quotes', () => {
  const unit = liveUnitFromSearch('?live-unit=2026-12-01')
  assert.equal(unit.id, '2026-12-01')
  assert.equal(unit.groups, liveDecember1Groups)
  assert.ok(liveUnits.includes(unit), 'December 1 remains registered after newer units are added')
  const [manga] = getLiveMangaGalleries(unit)
  assert.equal(manga?.id, 'mujinto-e-iede')
  assert.equal(manga?.title, '無人島へ家出')
  assert.deepEqual(manga.pages.map(page => page.id), [
    'mujinto-cover-ja',
    ...[224, 225, 226, 227, 228, 229].flatMap(page => [
      `mujinto-page-${page}-zh`,
      `mujinto-page-${page}-ja`,
    ]),
  ])
  assert.equal(unit.groups.length, 38)
  const entries = unit.groups.flatMap(group => group.entries)
  assert.equal(entries.length, 102)
  assert.equal(new Set(entries.map(entry => entry.expression)).size, entries.length)
  assert.equal(unit.groups.flatMap(group => group.examples).length, 64)
  assert.deepEqual([...new Set(unit.groups.flatMap(group => group.source?.label.match(/IMG_\d+\.PNG/g) ?? []))].sort(), ["IMG_3502.PNG","IMG_3504.PNG","IMG_3505.PNG","IMG_3506.PNG","IMG_3509.PNG","IMG_3510.PNG","IMG_3511.PNG","IMG_3512.PNG","IMG_3513.PNG","IMG_3514.PNG","IMG_3515.PNG","IMG_3516.PNG","IMG_3517.PNG","IMG_3518.PNG","IMG_3519.PNG"])
  for (const group of unit.groups) {
    assert.equal(group.source?.kind, 'note')
    assert.equal(group.source?.readAloud, false)
    assert.equal(getVisibleLiveSource(group), undefined)
    assert.ok(group.points.length && group.examples.length)
  }
  for (const expression of ["浪曲師の数も減ってしまった","池を埋め立て宅地を造成する","円弧の長さを測定する","児童書の翻訳家として活躍する","国の権限を民間に委嘱する","なかなかうまくいかないな","私の決心は固いんだ","見つかって連れ戻す","連れ戻されちゃ","待ちくたびれました"]) {
    assert.ok(entries.some(entry => entry.expression === expression), expression)
  }
  const nakanaka = unit.groups.find(group => group.id.endsWith('-nakanaka'))!
  assert.ok(nakanaka.source?.quote.includes('なかなかうまくいなかいな'))
  assert.ok(liveGroupSearchFields(nakanaka).some(field => field.includes('いなかいな')))
  const determination = unit.groups.find(group => group.id.endsWith('-determination'))!
  assert.equal(determination.source?.quote, '私の決心は硬いんだ')
  assert.ok(liveGroupSearchFields(determination).some(field => field.includes('硬いんだ')))
})
