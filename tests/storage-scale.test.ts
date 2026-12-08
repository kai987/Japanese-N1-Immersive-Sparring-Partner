import test from 'node:test'
import assert from 'node:assert/strict'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'
import { decodeProgress, initialProgress } from '../src/lib/progress.ts'
import { storageJournalPrefix } from '../src/lib/storageMerge.ts'
import { historySizes, ultraHistorySizes, learningHistory } from '../benchmarks/storage/fixture.ts'

class IndexedStorage implements StorageLike {
  private keys: string[]
  values: Map<string, string>
  constructor(entries: [string, string][]) { this.values = new Map(entries); this.keys = [...this.values.keys()] }
  get length() { return this.keys.length }
  key(i: number) { return this.keys[i] ?? null }
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { if (!this.values.has(key)) this.keys.push(key); this.values.set(key, value) }
}
for (const count of [...historySizes, ...ultraHistorySizes]) test('long mixed history preserves ' + count + ' operations, attempts and stale-tab changes', () => {
  const key = 'n1-progress', fixture = learningHistory(count), storage = new IndexedStorage(fixture.entries)
  storage.setItem(key, JSON.stringify(initialProgress))
  const a = new SharedStorage(key, initialProgress, decodeProgress, () => storage)
  const b = new SharedStorage(key, initialProgress, decodeProgress, () => storage, false)
  assert.deepEqual(a.getSnapshot().value, fixture.expected)
  assert.deepEqual(b.getSnapshot().value, fixture.expected)
  a.retry(); a.refresh(); b.refresh()
  a.update(previous => ({ ...previous, vocab: { ...previous.vocab, 'local-extra': 'mastered' } }))
  b.update(previous => ({ ...previous, grammar: { ...previous.grammar, 'peer-extra': 'review' } }))
  a.refresh(); b.refresh()
  const expected = structuredClone(fixture.expected)
  expected.vocab['local-extra'] = 'mastered'; expected.grammar['peer-extra'] = 'review'
  assert.deepEqual(a.getSnapshot().value, expected); assert.deepEqual(b.getSnapshot().value, expected)
  assert.equal([...storage.values.keys()].filter(name => name.startsWith(storageJournalPrefix(key))).length, count + 2)
  storage.setItem(key, JSON.stringify(initialProgress))
  const restored = new SharedStorage(key, initialProgress, decodeProgress, () => storage)
  assert.deepEqual(restored.getSnapshot().value, expected)
})
