import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { createBrowserLessons } from '../scripts/lib/browserData.ts'
import { createNoteSearchData, createCompoundCatalog } from '../scripts/lib/noteSearchData.ts'
import { compoundVerbSeries } from '../src/data/compound-verbs.ts'
import { normalizeSearchText } from '../src/lib/searchHighlight.ts'
import { createLessonSearchIndex, createProjectSearcher, searchProject, type LessonSearchIndex } from '../src/lib/projectSearch.ts'
import { applyLessonUpdate } from '../src/lib/noteSearchCache.ts'
import { packLessonSearchRelease, decodeLessonSearchIndex, decodeProjectNotesIndex, packLessonSearchIndex, packLessonSearchIndexV2, packProjectNotesIndex } from '../src/lib/searchIndexCodec.ts'

const data = createBrowserLessons()
const index = createLessonSearchIndex(data.lessons, data.reviewFocusByDate)
const packed = packLessonSearchIndex(index)
const notes = createNoteSearchData()

test('the compact wire format restores every original field and materially reduces the full-history payload', () => {
  const original = JSON.stringify(index), compact = JSON.stringify(packed)
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(compact)), index)
  const legacyV2 = JSON.stringify(packLessonSearchIndexV2(index))
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(legacyV2)), index, 'retained V2 releases remain readable')
  const v2 = { bytes: Buffer.byteLength(legacyV2), gzipBytes: gzipSync(legacyV2).length }
  const v3 = { bytes: Buffer.byteLength(compact), gzipBytes: gzipSync(compact).length }
  console.log('N1 index V2/V3 comparison: ' + JSON.stringify({ lessons: index.length, chunks: index.reduce((sum, row) => sum + row.chunks.length, 0), v2, v3 }))
  assert.ok(v3.bytes < v2.bytes * .8, 'V3 must materially reduce the existing compact index')
  assert.ok(v3.gzipBytes < v2.gzipBytes * .92, 'V3 must also reduce compressed transfer size')
  assert.ok(Buffer.byteLength(compact) < Buffer.byteLength(original) * .65)
  assert.ok(gzipSync(compact).length < gzipSync(original).length * .8)
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(original)), index, 'retained version-1 releases remain readable')
})

test('search projection preserves note destinations, exact-match priority, reading queries and all-result expansion', () => {
  const restoredNotes = decodeProjectNotesIndex(JSON.parse(JSON.stringify(packProjectNotesIndex(notes))))
  assert.deepEqual(restoredNotes, notes)
  const restored = decodeLessonSearchIndex(packed)
  for (const query of ['ない', 'いけない', 'はぐくむ', 'ﾌｧﾝﾀｼﾞｰ', 'ＡＰＩ', '折り返す おりかえす', '期限', '　～〜', '不存在的查询']) {
    for (const limit of [4, null]) assert.deepEqual(searchProject(query, restored, { notes: restoredNotes, limit }), searchProject(query, index, { notes, limit }))
  }
  const empty: LessonSearchIndex = []
  assert.deepEqual(searchProject('いけない', empty), [])
  assert.ok(searchProject('いけない', empty, { notes: restoredNotes }).some(group => group.kind === 'live'), 'query caches distinguish independently available note indexes')
})

test('invalid wire versions, string references and navigation targets fail before search rendering', () => {
  for (const value of [{}, { ...packed, version: 99 }, { ...packed, strings: [null] }, { ...packed, lessons: [['2026-11-20', 83, -1, []]] },
    { version: 2, strings: ['unknown-section', 'anchor', 'label', 'text', 'normalized'], lessons: [['2026-11-20', 83, 2, [[0, 1, 2, 3, 4, 4, null]]]] }]) {
    assert.throws(() => decodeLessonSearchIndex(value), /Invalid search/)
  }
})

test('the initial compound catalog retains exact editorial word links without importing teaching bodies', () => {
  const catalog = createCompoundCatalog()
  for (const item of catalog) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'title', 'words'])
    const original = compoundVerbSeries.find(series => series.id === item.id)!
    assert.deepEqual(item.words, [...new Set([...original.triggers, ...original.groups.flatMap(group => group.words.map(word => word.word))].map(normalizeSearchText))])
  }
  assert.ok(Buffer.byteLength(JSON.stringify(catalog)) < 10_000)
})

test('fetched note projection rejects malformed tables and destinations', () => {
  const valid = packProjectNotesIndex(notes)
  for (const invalid of [null, {}, { ...valid, version: 2 }, { ...valid, strings: [null] },
    { ...valid, compounds: [['', 0, 0, [], [], [], [], []]] },
    { ...valid, live: [['unit', 'bad-date', 0, 'group', 0, 0, [], [], []]] },
    { ...valid, live: [['unit', '2026-12-01', -1, 'group', 0, 0, [], [], []]] }]) {
    assert.throws(() => decodeProjectNotesIndex(invalid), /Invalid (note search|search string)/)
  }
})

test('V3 restores exact build-time UTF-16 strings without rerunning locale or Unicode normalization', () => {
  const cases = [
    ['ＡＰＩ　Ｎ１ ガ ﾊﾟ', 'api n1 ガ パ'],
    ['😀𠮷野家👩‍💻　Ａ', '𠮷野家 a'],
    ['İΣ ㍿ K ﬁ ﬃ', 'i σ 株式会社 k fi ffi'],
    ['。 、 ！！', ''], ['', 'literal replacement'],
    ['日本語の原文', '日本語の原文'], ['abc', 'xyz'],
    ['ａ'.repeat(40), 'a'.repeat(40)],
    ['a'.repeat(200) + '！b'.repeat(100), 'a'.repeat(200) + ' b'.repeat(100)],
    ['original with repeated characters', 'intentionally not derived by NFKC'],
    ['\ud800x\udc00', '\ud800 y \udc00'],
  ]
  const input: LessonSearchIndex = [{ lesson: { date: '2026-12-01', day: 1, title: 'fixture' },
    chunks: [...cases, ...cases].map(([text, normalized], n) => ({ section: 'immersion', anchor: 'anchor-' + n,
      label: 'label', text, priority: 25, normalized, compact: normalized.replace(/\s+/g, ''), readingMode: 'analysis' })) }]
  const packed = packLessonSearchIndex(input)
  assert.equal(packed.version, 3)
  assert.equal(packed.texts.length, cases.length, 'identical pairs are deduplicated without losing separate destinations')
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(JSON.stringify(packed))), input)
  assert.deepEqual(decodeLessonSearchIndex(packLessonSearchIndexV2(input)), input)
})

test('V3 rejects invalid pair references and unsafe patch operations including unused rows', () => {
  const fixture = { version: 3, strings: ['today', 'anchor', 'label', 'abcdefgh', 'title'], texts: [[3, [4, -1, 'X', 3]]],
    lessons: [['2026-12-01', 1, 4, [[0, 1, 2, 0, 38, null]]]] }
  assert.equal(decodeLessonSearchIndex(fixture)[0].chunks[0].normalized, 'abcdXfgh')
  for (const texts of [null, [[-1, null]], [[3, 99]], [[3, [0]]], [[3, [-9]]], [[3, [9]]], [[3, [1.5]]],
    [[3, [1, {}]]], [[3, ['']]], [[3, [2, -7]]], [[3, null], [3, [Number.MAX_SAFE_INTEGER]]]]) {
    assert.throws(() => decodeLessonSearchIndex({ ...fixture, texts }), /Invalid search/)
  }
  assert.throws(() => decodeLessonSearchIndex({ ...fixture, lessons: [['2026-12-01', 1, 4, [[0, 1, 2, 99, 38, null]]]] }), /Invalid search/)
})


test('session cache bounds survive broad and repeated full-corpus searches without changing results', () => {
  const searcher = createProjectSearcher()
  const empty: LessonSearchIndex = []
  searcher.search('ない', empty, { notes })
  assert.equal(searcher.stats().entries, 1)
  const queries = ['ない', 'の', 'に', 'を', 'する', 'ある', 'いけない', '期限', '間に合う', '日', '本', '学', 'こと', 'いう', 'おりかえす', 'ＡＰＩ', 'はぐくむ', '期待外れ']
  for (const query of queries) {
    for (const limit of [4, null]) assert.deepEqual(searcher.search(query, index, { notes, limit }), searchProject(query, index, { notes, limit }))
    const stats = searcher.stats()
    assert.ok(stats.entries <= 12 && stats.rows <= 2048 && stats.textUnits <= 4096)
  }
  searcher.clear()
  assert.deepEqual(searcher.stats(), { entries: 0, rows: 0, textUnits: 0 })
  searcher.search('ない', empty, { notes })
  searcher.search('間に合う', index, { notes })
  assert.equal(searcher.stats().entries, 1, 'old partial-resource ranking cache is released')
})

test('daily updates restore the exact full index across the supported cache window', () => {
  const { full, update } = packLessonSearchRelease(index)
  assert.ok(update)
  for (const gap of [1, update.lessons.length]) {
    const base = packLessonSearchIndex(index.slice(gap))
    assert.deepEqual(applyLessonUpdate(base, update), full)
  }
  assert.ok(gzipSync(JSON.stringify(update)).length < gzipSync(JSON.stringify(full)).length / 4)
})
