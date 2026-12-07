import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { SharedStorage, exactReplayBudget } from '../../src/lib/sharedStorage.ts'
import { decodeProgress, initialProgress } from '../../src/lib/progress.ts'
import { historySizes, learningHistory } from './fixture.ts'

const key = 'n1-progress', prefix = 'n1-record-journal-v1:n1-progress:'
class IndexedStorage {
  constructor(entries) { this.values = new Map(entries); this.keys = [...this.values.keys()]; this.reads = 0; this.enumerations = 0 }
  get length() { return this.keys.length }
  key(i) { this.enumerations++; return this.keys[i] ?? null }
  getItem(key) { this.reads++; return this.values.get(key) ?? null }
  setItem(key, value) { if (!this.values.has(key)) this.keys.push(key); this.values.set(key, value) }
}
function run(fixture, memoize) {
  const storage = new IndexedStorage(fixture.entries)
  storage.setItem(key, JSON.stringify(initialProgress))
  let decodes = 0
  const decode = value => { decodes++; return decodeProgress(value) }
  const sample = task => {
    const reads = storage.reads, enumerations = storage.enumerations, before = decodes
    const start = performance.now(), value = task()
    return { value, stats: { ms: performance.now() - start, reads: storage.reads - reads,
      keyEnumerations: storage.enumerations - enumerations, decodes: decodes - before } }
  }
  const cold = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  const a = cold.value
  assert.deepEqual(a.getSnapshot().value, fixture.expected)
  a.retry(); a.refresh()
  const b = new SharedStorage(key, initialProgress, decode, () => storage, memoize)
  b.refresh()
  const unchanged = sample(() => a.refresh())
  const save = sample(() => a.update(previous => ({ ...previous, vocab: { ...previous.vocab, 'benchmark-new': 'mastered' } })))
  const sync = sample(() => b.refresh())
  const expected = { ...fixture.expected, vocab: { ...fixture.expected.vocab, 'benchmark-new': 'mastered' } }
  assert.deepEqual(a.getSnapshot().value, expected); assert.deepEqual(b.getSnapshot().value, expected)
  const restored = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  assert.deepEqual(restored.value.getSnapshot().value, expected)
  storage.setItem(key, JSON.stringify(initialProgress))
  const recovery = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  assert.deepEqual(recovery.value.getSnapshot().value, expected)
  assert.equal([...storage.values.keys()].filter(name => name.startsWith(prefix)).length, fixture.count + 1)
  return { cold: cold.stats, unchanged: unchanged.stats, save: save.stats, sync: sync.stats, restored: restored.stats, recovery: recovery.stats }
}
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)]
const results = []
for (const count of historySizes) {
  const fixture = learningHistory(count), samples = { reference: [], memo: [] }
  run(fixture, false); run(fixture, true)
  for (let round = 0; round < 5; round++) for (const mode of round % 2 ? ['memo','reference'] : ['reference','memo'])
    samples[mode].push(run(fixture, mode === 'memo'))
  const medians = Object.fromEntries(Object.entries(samples).map(([mode, rows]) => [mode,
    Object.fromEntries(Object.keys(rows[0]).map(phase => [phase, Object.fromEntries(Object.keys(rows[0][phase]).map(metric =>
      [metric, median(rows.map(row => row[phase][metric]))]))]))]))
  assert.equal(medians.reference.unchanged.reads, medians.memo.unchanged.reads)
  assert.equal(medians.reference.unchanged.keyEnumerations, medians.memo.unchanged.keyEnumerations)
  const result = { count, attempts: fixture.attemptCount, journalTextUnits: fixture.journalTextUnits, samples, medians }
  results.push(result)
  console.log('N1 long history medians: ' + JSON.stringify({ count, attempts: fixture.attemptCount, journalTextUnits: fixture.journalTextUnits, medians }))
}
const report = { schema: 1, node: process.version, exactReplayBudget, results,
  scope: 'Paired Node measurements, same implementation with exact-replay reuse disabled/enabled, constant-time in-memory storage. Not real browser disk/event latency.' }
if (process.env.N1_STORAGE_REPORT) {
  mkdirSync(dirname(process.env.N1_STORAGE_REPORT), { recursive: true })
  writeFileSync(process.env.N1_STORAGE_REPORT, JSON.stringify(report, null, 2) + '\n')
}
