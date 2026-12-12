import test from 'node:test'
import assert from 'node:assert/strict'
import { liveUnits } from '../src/data/live-reaction-units.ts'

test('December 11 afternoon screenshots append once, retaining the morning notes and manga', () => {
  const unit = liveUnits.find(unit => unit.id === '2026-12-11')!
  const morning = unit.groups.filter(group => !group.id.startsWith('live-2026-12-11-pm-'))
  const afternoon = unit.groups.filter(group => group.id.startsWith('live-2026-12-11-pm-'))
  assert.equal(morning.length, 22)
  assert.equal(morning.flatMap(group => group.entries).length, 42)
  assert.equal(afternoon.length, 23)
  const entries = afternoon.flatMap(group => group.entries)
  assert.deepEqual(entries.map(entry => entry.expression), ["予感がする","感じがする","気がする","考えなきゃ","考えなくちゃ","考えないとね","タクシーを拾う","それぐらいのことなら簡単じゃない","もったいない","予算が足りない","物足りない","自信不足","睡眠不足","水不足","時代の変遷","時代の移り変わり","画面遷移","機嫌が悪そう","悪人みたいだ","毎日走ることだ","近寄らないことだ","ヒモなんてなさけない","最近ついてないね","壁にぶつかる","遠慮したらどうだ","明日から走ったらどう？","ちょっと勉強したら？","試合に負ける","ゲームに勝つ","ひょっとして合格できるかもね","迷っているところへ／ところに","読んでいるところを見つかった","多感な時期","一撃でやっつける","んじゃないか","のではないか","気がしてきた","希望が見えてきたぞ","わかってきた","寒くなってきた","走ってきた","頑張ってきた","捨ててくる","用意してある","ありそうにない","ありそうもない","寒がらないで","怖がらないで"])
  assert.equal(new Set(unit.groups.flatMap(group => group.entries.map(entry => entry.expression))).size, 90)
  assert.equal(afternoon.flatMap(group => group.examples).length, 48)
  assert.equal(unit.countLabel, '45 组知识点 · 90 条表达')
  assert.deepEqual(unit.manga, liveUnits.find(unit => unit.id === '2026-12-10')!.manga)
  for (const group of afternoon) {
    assert.equal(group.source?.kind, 'note')
    assert.equal(group.source?.readAloud, false)
    assert.ok(group.source?.label.includes('IMG_3638.webp') || group.source?.label.includes('IMG_3639.webp'))
    assert.ok(group.points.length)
  }
})
