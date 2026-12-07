import assert from 'node:assert/strict'
import test from 'node:test'
import { RankingCache, searchRankingBudget } from '../src/lib/rankingCache.ts'
import { buildTextProjection, getSearchRanges, normalizeSearchText } from '../src/lib/searchHighlight.ts'

test('rank cache is LRU and bounded by entry count, ranked rows and key units', () => {
  const cache = new RankingCache<number>()
  for (let i = 0; i < searchRankingBudget.entries; i++) cache.set('q' + i, i, 1)
  assert.equal(cache.get('q0'), 0)
  cache.set('extra', 99, 1)
  assert.equal(cache.get('q0'), 0)
  assert.equal(cache.get('q1'), undefined)
  cache.clear()
  for (let i = 0; i < 12; i++) cache.set('broad-' + i, i, 400)
  assert.deepEqual(cache.stats(), { entries: 5, rows: 2000, textUnits: 37 })
  cache.set('oversize', 100, 2049)
  cache.set('x'.repeat(257), 100, 1)
  assert.equal(cache.get('oversize'), undefined)
  assert.equal(cache.get('x'.repeat(257)), undefined)
  cache.set('broad-11', 111, 5)
  assert.equal(cache.stats().rows, 1605)
  cache.clear()
  assert.deepEqual(cache.stats(), { entries: 0, rows: 0, textUnits: 0 })
})

test('packed projection matches every grapheme offset including expansions and non-BMP characters', () => {
  const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' })
  for (const input of ['ｶﾞ　ＡＰＩ', '𠮷野家👩‍💻', '㍿ ﬁ ﬃ ガ', '～　〜', 'a'.repeat(70_000) + '𠮷']) {
    const expected: number[] = []
    let normalized = ''
    for (const { segment, index } of segmenter.segment(input)) {
      const value = normalizeSearchText(segment)
      normalized += value
      for (let i = 0; i < value.length; i++) expected.push(index, index + segment.length)
    }
    const actual = buildTextProjection(input)
    assert.equal(actual.normalized, normalized)
    assert.ok(actual.offsets instanceof Uint32Array)
    assert.equal(actual.offsets.byteLength, expected.length * 4)
    assert.deepEqual([...actual.offsets], expected)
  }
  assert.deepEqual(getSearchRanges('ｶﾞと𠮷', 'ガ 𠮷'), [{ start: 0, end: 2 }, { start: 3, end: 5 }])
})
