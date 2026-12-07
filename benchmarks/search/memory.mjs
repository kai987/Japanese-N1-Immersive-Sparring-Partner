import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { buildTextProjection, normalizeSearchText } from '../../src/lib/searchHighlight.ts'
import { decodeLessonSearchIndex, decodeProjectNotesIndex } from '../../src/lib/searchIndexCodec.ts'
import { createProjectSearcher } from '../../src/lib/projectSearch.ts'

if (!global.gc) throw Error('Run with node --expose-gc benchmarks/search/memory.mjs')
const dist = process.argv[2] || 'dist'
const manifest = JSON.parse(readFileSync(join(dist, 'n1-release.json'), 'utf8'))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
function verified(path) {
  const bytes = readFileSync(join(dist, path))
  assert.equal(bytes.length, manifest.files[path].bytes)
  assert.equal(digest(bytes), manifest.files[path].sha256)
  return JSON.parse(bytes)
}
const index = decodeLessonSearchIndex(verified(manifest.searchIndex))
const notes = decodeProjectNotesIndex(verified(manifest.noteSearchIndex))
const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' })
function legacy(text) {
  let normalized = ''
  const offsets = []
  for (const { segment, index } of segmenter.segment(text)) {
    const value = normalizeSearchText(segment); normalized += value
    for (let i = 0; i < value.length; i++) offsets.push({ start: index, end: index + segment.length })
  }
  return { normalized, offsets, units: text.length + normalized.length + offsets.length * 2 }
}
// Fill one logical projection-cache budget from real distinct lesson texts.
const texts = []
let units = 0, offsetCount = 0
for (const text of new Set(index.flatMap(row => row.chunks.map(chunk => chunk.text)))) {
  const packed = buildTextProjection(text)
  if (packed.units > 8192 || units + packed.units > 32768) continue
  const original = legacy(text)
  assert.equal(packed.normalized, original.normalized)
  assert.ok(original.offsets.every((range, i) => range.start === packed.offsets[i * 2] && range.end === packed.offsets[i * 2 + 1]))
  texts.push(text); units += packed.units; offsetCount += original.offsets.length
  if (texts.length === 128) break
}
const copies = 16, samples = { objects: [], packed: [] }
const gc = () => { global.gc(); global.gc() }
function measure(build) {
  gc()
  const before = process.memoryUsage(), start = performance.now()
  const retained = Array.from({ length: copies }, () => texts.map(build))
  const ms = performance.now() - start
  gc()
  const after = process.memoryUsage()
  const heapBytes = after.heapUsed - before.heapUsed, arrayBufferBytes = after.arrayBuffers - before.arrayBuffers
  assert.equal(retained.length, copies)
  assert.equal(retained[0].length, texts.length)
  return { ms, heapBytes, arrayBufferBytes, retainedBytes: heapBytes + arrayBufferBytes }
}
for (let round = 0; round < 5; round++) {
  for (const mode of round % 2 ? ['packed', 'objects'] : ['objects', 'packed']) samples[mode].push(measure(mode === 'packed' ? buildTextProjection : legacy))
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const summaries = Object.fromEntries(Object.entries(samples).map(([mode, rows]) => [mode, Object.fromEntries(Object.keys(rows[0]).map(key => [key, median(rows.map(row => row[key]))]))]))
const searcher = createProjectSearcher()
const queries = ['ない', 'の', 'に', 'を', 'する', 'ある', 'いけない', '期限', '間に合う', '日', '本', '学', 'こと', 'いう', 'おりかえす', 'ＡＰＩ', 'はぐくむ', '期待外れ']
const rankings = []
for (const query of queries) {
  const results = searcher.search(query, index, { notes, limit: null })
  rankings.push({ query, rows: results.reduce((n, group) => n + group.total, 0), retained: searcher.stats() })
}
searcher.clear()
console.log(JSON.stringify({ node: process.version, releaseIndexSha256: manifest.files[manifest.searchIndex].sha256,
  lessons: index.length, chunks: index.reduce((sum, row) => sum + row.chunks.length, 0), projection: { texts: texts.length, units, offsetCount, copies, samples, summaries },
  rankings, cleared: searcher.stats(),
  scope: 'Isolated retained projection heap + ArrayBuffer delta, not total browser/Worker memory; GC and allocator variation apply.' }, null, 2))
