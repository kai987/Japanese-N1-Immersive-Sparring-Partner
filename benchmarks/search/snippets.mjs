import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { decodeLessonSearchIndex, decodeProjectNotesIndex } from '../../src/lib/searchIndexCodec.ts'
import { firstSearchOffset, getSearchRanges, getSearchTerms, normalizeSearchText } from '../../src/lib/searchHighlight.ts'

const dist = process.argv[2] || 'dist'
const release = JSON.parse(readFileSync(join(dist, 'n1-release.json'), 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
function load(path) {
  const bytes = readFileSync(join(dist, path))
  assert.equal(bytes.length, release.files[path].bytes)
  assert.equal(hash(bytes), release.files[path].sha256)
  return JSON.parse(bytes)
}
const lessons = decodeLessonSearchIndex(load(release.searchIndex))
const notes = decodeProjectNotesIndex(load(release.noteSearchIndex))
const queries = ['ない', 'の', 'に', 'する', 'こと', '学習', '間に 合う', 'ＡＰＩ', '期限', 'いけない', 'おりかえす', '𠮷', '不存在的查询']
const originals = [...new Set([
  ...lessons.flatMap(row => row.chunks.map(chunk => chunk.text)),
  ...notes.live.flatMap(item => item.fields.map(field => field.text)),
  ...notes.compounds.flatMap(item => item.fields.map(field => field.text)),
].map(text => text.replace(/\s+/g, ' ').trim()))].filter(text => text.length > 112)
// Fixed stratified sample fitting the existing bounded projection cache
// (we exercise repeated snippets rather than measuring corpus-wide decode).
const texts = []
let units = 0
for (let i = 0; i < originals.length; i += 11) {
  const text = originals[i], estimate = text.length * 4
  if (units + estimate > 25_000 || estimate > 8000) continue
  texts.push(text); units += estimate
  if (texts.length >= 32) break
}
assert.ok(texts.length >= 12)
const prepared = queries.map(raw => ({ raw, terms: getSearchTerms(raw), phrase: normalizeSearchText(raw) }))
const old = (text, query) => getSearchRanges(text, query.raw)[0]?.start ?? -1
const next = (text, query) => firstSearchOffset(text, query.terms, query.phrase)
for (const text of texts) for (const query of prepared) assert.equal(next(text, query), old(text, query))
let checksum = 0
const repeats = 30
function measure(fn) {
  let total = 0
  const start = performance.now()
  for (let round = 0; round < repeats; round++) for (const query of prepared) for (const text of texts) total += fn(text, query)
  checksum += total
  return performance.now() - start
}
// Both implementations share the same projection cache; warm both before
// alternating order. The legacy comparator includes per-result query
// normalization and complete merged-range construction.
measure(old); measure(next)
const samples = { fullRanges: [], firstOffset: [] }
for (let i = 0; i < 5; i++) for (const mode of i % 2 ? ['firstOffset', 'fullRanges'] : ['fullRanges', 'firstOffset'])
  samples[mode].push(measure(mode === 'fullRanges' ? old : next))
const median = rows => [...rows].sort((a,b) => a-b)[2]
console.log('N1 snippet offset benchmark: ' + JSON.stringify({
  node: process.version, lessonIndexSha256: release.files[release.searchIndex].sha256, noteIndexSha256: release.files[release.noteSearchIndex].sha256,
  texts: texts.length, queries: queries.length, repeats, callsPerSample: texts.length * queries.length * repeats,
  samples, medianMs: { fullRanges: median(samples.fullRanges), firstOffset: median(samples.firstOffset) }, checksum,
  scope: 'Isolated warmed snippet offset lookup; not complete search or UI latency.'
}))
