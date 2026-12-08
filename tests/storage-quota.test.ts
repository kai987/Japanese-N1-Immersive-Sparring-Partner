import test from 'node:test'
import assert from 'node:assert/strict'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { storageJournalPrefix, type StorageMutation } from '../src/lib/storageMerge.ts'
import { learningHistory } from '../benchmarks/storage/fixture.ts'

class QuotaStorage implements StorageLike {
  readonly values = new Map<string,string>()
  private keys: string[] = []
  units = 0
  limit = Infinity
  get length() { return this.keys.length }
  key(i: number) { return this.keys[i] ?? null }
  getItem(k: string) { return this.values.get(k) ?? null }
  setItem(k: string, v: string) {
    const old = this.values.get(k)
    const next = this.units + v.length - (old?.length ?? -k.length)
    if (next > this.limit) throw new DOMException('fixture quota exceeded', 'QuotaExceededError')
    if (old === undefined) this.keys.push(k)
    this.values.set(k,v); this.units = next
  }
  removeItem(k: string) {
    const old = this.values.get(k)
    if (old === undefined) return
    this.units -= k.length + old.length
    this.values.delete(k); this.keys = this.keys.filter(key => key !== k)
  }
}
const key = 'n1-progress', prefix = storageJournalPrefix(key)
test('quota failure retains multiple pending edits and retries without losing any 10k historic rows', () => {
  const fixture = learningHistory(10000), storage = new QuotaStorage()
  for (const [k,v] of fixture.entries) storage.setItem(k,v)
  storage.setItem(key, JSON.stringify(fixture.expected))
  storage.setItem('unrelated-test-filler','x'.repeat(8192))
  const store = new SharedStorage(key, initialProgress, decodeProgress, () => storage)
  storage.limit = storage.units
  store.update(p => ({ ...p, vocab: { ...p.vocab, 'new-local': 'mastered' } }))
  store.update(p => ({ ...p, grammar: { ...p.grammar, 'new-grammar': 'review' } }))
  assert.equal(store.getSnapshot().failed,true)
  const expected = structuredClone(fixture.expected)
  expected.vocab['new-local'] = 'mastered'; expected.grammar['new-grammar'] = 'review'
  // The read-only refresh used by backup includes pending edits.
  store.refresh(false)
  assert.deepEqual(store.getSnapshot().value,expected)
  assert.equal(store.getSnapshot().failed,true)
  assert.deepEqual(JSON.parse(storage.getItem(key)!),fixture.expected)
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith(prefix)).length,10000)
  for (const [k,v] of fixture.entries) assert.equal(storage.getItem(k),v)
  // Only the synthetic unrelated filler is removed, never a learning record.
  storage.removeItem('unrelated-test-filler')
  store.retry()
  assert.equal(store.getSnapshot().failed,false)
  assert.deepEqual(store.getSnapshot().value,expected)
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith(prefix)).length,10002)
  const reopened = new SharedStorage(key,initialProgress,decodeProgress,()=>storage)
  assert.deepEqual(reopened.getSnapshot().value,expected)
})

test('successful journal append followed by projection quota failure is recoverable after reload', () => {
  const storage = new QuotaStorage()
  storage.setItem(key, JSON.stringify(initialProgress))
  // Allow a journal record but not its subsequent large projection.
  const original = storage.setItem.bind(storage)
  storage.setItem = (k,v) => {
    if (k === key) throw new DOMException('fixture projection quota exceeded','QuotaExceededError')
    original(k,v)
  }
  const store = new SharedStorage(key,initialProgress,decodeProgress,()=>storage)
  store.update(p => ({ ...p, vocab: { ...p.vocab, durable: 'mastered' } }))
  assert.equal(store.getSnapshot().failed,true)
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith(prefix)).length,1)
  const reopened = new SharedStorage(key,initialProgress,decodeProgress,()=>storage)
  assert.equal(reopened.getSnapshot().value.vocab.durable,'mastered')
  storage.setItem = original
  reopened.retry()
  assert.equal(reopened.getSnapshot().failed,false)
  assert.equal(JSON.parse(storage.getItem(key)!).vocab.durable,'mastered')
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith(prefix)).length,1)
})

test('deterministic 2.5 Mi-unit quota stops accepting new rows but preserves every accepted row', () => {
  const fixture = learningHistory(50000), storage = new QuotaStorage()
  storage.limit = 2.5 * 1024 * 1024
  let accepted = 0
  for (const [k,v] of fixture.entries) {
    try { storage.setItem(k,v); accepted++ }
    catch (error) { assert.equal((error as Error).name,'QuotaExceededError'); break }
  }
  assert.ok(accepted > 10000 && accepted < 50000)
  assert.equal(storage.length, accepted)
  for (const [k,v] of fixture.entries.slice(0, accepted)) assert.equal(storage.getItem(k),v)
  assert.equal(storage.getItem(fixture.entries[accepted][0]),null)
  const expected = learningHistory(accepted).expected
  const restored = new SharedStorage(key,initialProgress,decodeProgress,()=>storage)
  assert.deepEqual(restored.getSnapshot().value,expected)
  console.log('N1 simulated quota: '+JSON.stringify({ accepted, attempted:fixture.count, textUnits:storage.units, limit:storage.limit }))
})
