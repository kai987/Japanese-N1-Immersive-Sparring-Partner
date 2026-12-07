import assert from 'node:assert/strict'
import test from 'node:test'
import { rankLessons } from '../src/lib/lessonRanking.ts'
import { createLessonSearchIndex, type IndexedSearchChunk, type LessonSearchIndex, type PreparedQuery } from '../src/lib/projectSearch.ts'
import { firstSearchOffset, getSearchRanges, getSearchTerms, normalizeSearchText, type SearchRange } from '../src/lib/searchHighlight.ts'
import { validateContent } from '../scripts/validate-content.ts'

// Independent pre-optimization greedy UTF-16 reference; compare full
// ordered rankings, scores, exact anchors and hit counts, not only top hits.
function legacyFuzzy(query: string, target: string) {
  if (query.length < 3 || target.length < query.length) return 0
  let q = 0, start = -1, end = -1
  for (let i = 0; i < target.length && q < query.length; i++) {
    if (target[i] === query[q]) {
      if (start === -1) start = i
      end = i
      q++
    }
  }
  if (q !== query.length || start === -1) return 0
  const density = query.length / (end - start + 1)
  return density >= .45 ? 18 * density : 0
}
function prepare(raw: string): PreparedQuery {
  const normalized = raw.normalize('NFKC').toLocaleLowerCase('ja-JP').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return { raw, normalized, compact: normalized.replace(/\s+/g, ''), tokens: normalized.split(/\s+/).filter(Boolean), terms: getSearchTerms(raw), literal: normalizeSearchText(raw) }
}
function oldScore(query: PreparedQuery, chunk: IndexedSearchChunk) {
  if (!query.normalized || !query.compact || !chunk.compact) return 0
  let score = 0
  if (chunk.compact === query.compact) score += 160
  else if (chunk.compact.startsWith(query.compact)) score += 105
  else if (chunk.compact.includes(query.compact)) score += 78
  if (query.tokens.length > 1) {
    const matched = query.tokens.filter(token => chunk.normalized.includes(token)).length
    score += matched === query.tokens.length ? 52 : matched / query.tokens.length * 24
  }
  if (!score) score += legacyFuzzy(query.compact, chunk.compact)
  return score ? score + chunk.priority : 0
}
function oldRank(query: PreparedQuery, index: LessonSearchIndex) {
  return index.flatMap(({ lesson, chunks }) => {
    let best: IndexedSearchChunk | undefined, bestScore = 0, hits = 0
    for (const chunk of chunks) {
      const score = oldScore(query, chunk)
      if (score <= 0) continue
      hits++
      if (score > bestScore) { best = chunk; bestScore = score }
    }
    return best ? [{ lesson, best, hits, score: bestScore + Math.min(hits, 8) * 2 }] : []
  }).sort((a, b) => b.score - a.score || b.lesson.date.localeCompare(a.lesson.date))
}
test('native fuzzy lookup preserves full real-corpus rankings for multilingual, sparse and absent queries', () => {
  const index = createLessonSearchIndex(validateContent().lessons, {})
  for (const raw of ['間に合う', '情報処理', 'ＡＰＩ', '日语 期限', 'はぐくむ', 'ﾌｧﾝﾀｼﾞｰ', 'プロジェクト', '期待外れ', '山見える', 'ふんばる', '中文翻译', '𠮷野家', 'zzzzzzzz', '～ 〜', '']) {
    const query = prepare(raw)
    assert.deepEqual(rankLessons(query, index), oldRank(query, index), raw)
  }
})

test('fuzzy lookup preserves greedy code-unit matching across deterministic edge cases', () => {
  const alphabet = ['a', 'b', 'あ', '漢', '𠮷', '😀']
  let state = 71521
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state }
  const word = (n: number) => Array.from({ length: n }, () => alphabet[next() % alphabet.length]).join('')
  for (let i = 0; i < 800; i++) {
    const query = prepare(word(next() % 9)), text = word(next() % 40)
    const index: LessonSearchIndex = [{ lesson: { date: '2026-12-07', day: 1, title: 'fixture' },
      chunks: [{ section: 'today', anchor: 'fixture', label: '', text, priority: 25, normalized: text, compact: text }] }]
    assert.deepEqual(rankLessons(query, index), oldRank(query, index))
  }
})

function oldRanges(text: string, query: string): SearchRange[] {
  const terms = getSearchTerms(query)
  if (!terms.length) return []
  const phrase = normalizeSearchText(query)
  if (!terms.includes(phrase)) terms.push(phrase)
  let normalized = ''
  const offsets: SearchRange[] = []
  for (const { segment, index } of new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)) {
    const value = normalizeSearchText(segment)
    normalized += value
    for (let i = 0; i < value.length; i++) offsets.push({ start: index, end: index + segment.length })
  }
  const ranges: SearchRange[] = []
  for (const term of terms) {
    for (let at = normalized.indexOf(term); at !== -1; at = normalized.indexOf(term, at + 1)) {
      ranges.push({ start: offsets[at].start, end: offsets[at + term.length - 1].end })
    }
  }
  const merged: SearchRange[] = []
  for (const range of ranges.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const previous = merged.at(-1)
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}
test('cached Unicode projections preserve original grapheme offsets and never expose mutable cached state', () => {
  const texts = ['ﾌｧﾝﾀｼﾞｰ ｶﾞ が ガ ＡＰＩ', '𠮷野家 😀 👩‍💻 𠮷野家', 'ΑΒΣ Σ İ Straße ㍿', '間に 合う ～ ない〜 ない', '', '　　〜']
  const queries = ['ガ', 'ファンタジー', 'api', '𠮷', '😀', '👩‍💻', 'σ', 'i', '株式会社', '間に合う', 'ない ない', '～', 'not found', '']
  const verify = () => {
    for (const text of texts) for (const query of queries) {
      const expected = oldRanges(text, query), actual = getSearchRanges(text, query)
      assert.deepEqual(actual, expected)
      assert.equal(firstSearchOffset(text, getSearchTerms(query), normalizeSearchText(query)), expected[0]?.start ?? -1)
      if (actual[0]) actual[0].end = 0
      assert.deepEqual(getSearchRanges(text, query), expected)
    }
  }
  verify()
  // Churn both entry and size bounds and include an oversized projection.
  for (let i = 0; i < 160; i++) {
    const text = String(i) + '学習'.repeat(100)
    assert.deepEqual(getSearchRanges(text, '習'), oldRanges(text, '習'))
  }
  const large = '日本語'.repeat(3000)
  assert.deepEqual(getSearchRanges(large, '語'), oldRanges(large, '語'))
  verify()
})


test('first snippet offset agrees with independent full-range reference across real lesson text and repeated matches', () => {
  const corpus = createLessonSearchIndex(validateContent().lessons, {})
  const texts = [...new Set(corpus.flatMap(row => row.chunks.map(chunk => chunk.text.replace(/\s+/g, ' ').trim())))].filter(text => text.length > 112)
  // Deterministically cover every twentieth long text and all common
  // Unicode/phrase edge cases without running a second full site suite.
  const queries = ['ない', 'の', 'に', 'こと', 'する', '間に 合う', 'ＡＰＩ', '𠮷', 'ｶﾞ', '期限', '不存在', '～', '']
  for (const text of texts.filter((_, i) => i % 20 === 0).concat('学習'.repeat(2000), '𠮷 ｶﾞ ㍿ 👩‍💻'.repeat(80))) {
    for (const query of queries) {
      const expected = oldRanges(text, query)[0]?.start ?? -1
      assert.equal(firstSearchOffset(text, getSearchTerms(query), normalizeSearchText(query)), expected, query)
    }
  }
})
