import test from 'node:test'
import assert from 'node:assert/strict'
import { JournalValidationCache, journalValidationBudget } from '../src/lib/journalValidationCache.ts'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'
import { decodeProgress, initialProgress } from '../src/lib/progress.ts'
import { storageJournalPrefix } from '../src/lib/storageMerge.ts'

test('validation cache has independent row/text budgets and prunes deleted IDs', () => {
  const cache = new JournalValidationCache()
  const count = journalValidationBudget.entries
  for (let i = 0; i < count + 2; i++) cache.remember('id-' + i, { encoded: 'a', valid: true })
  assert.equal(cache.stats().entries, count)
  assert.equal(cache.get('id-' + count, 'a'), undefined)
  assert.equal(cache.get('id-0', 'a')?.valid, true)
  assert.equal(cache.get('id-0', 'b'), undefined)
  cache.remember('id-0', { encoded: 'b', valid: false })
  assert.equal(cache.get('id-0', 'b')?.valid, false)
  cache.prune(new Set(['id-0']))
  assert.deepEqual(cache.stats(), { entries: 1, textUnits: 5 })
  cache.remember('oversized', { encoded: 'x'.repeat(journalValidationBudget.textUnits), valid: true })
  assert.equal(cache.get('oversized', 'x'.repeat(journalValidationBudget.textUnits)), undefined)
  assert.deepEqual(cache.stats(), { entries: 1, textUnits: 5 })
  const size = Math.floor(journalValidationBudget.textUnits / 4)
  for (let i = 0; i < 5; i++) cache.remember('large-' + i, { encoded: 'x'.repeat(size), valid: true })
  assert.ok(cache.stats().textUnits <= journalValidationBudget.textUnits)
  assert.equal(cache.stats().entries, 4)
  cache.prune(new Set())
  assert.deepEqual(cache.stats(), { entries: 0, textUnits: 0 })
})

test('excess validation rows still replay and deleted IDs must be checked when reintroduced', () => {
  const key = 'bounded-validation', prefix = storageJournalPrefix(key)
  const values = new Map<string, string>([[key, JSON.stringify(initialProgress)]])
  let keys: string[] = []
  const storage: StorageLike = { get length() { return keys.length }, key(i) { return keys[i] ?? null },
    getItem(name) { return values.get(name) ?? null }, setItem(name, value) { values.set(name, value); keys = [...values.keys()] } }
  const large = 'a'.repeat(600_000)
  const row = (id: string, word: string, value: string) => JSON.stringify({ version: 1, id, clock: 1,
    changes: [{ path: ['vocab', word], kind: 'set', value }] })
  values.set(prefix + 'resident', row('resident', 'word', 'review'))
  // Fit three long rows in the text budget; all four must still replay.
  for (let i = 0; i < 4; i++) values.set(prefix + 'long-' + i, row('long-' + i, large + i, 'mastered'))
  keys = [...values.keys()]
  let decodes = 0
  const state = new SharedStorage(key, initialProgress, value => { decodes++; return decodeProgress(value) }, () => storage, false)
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, 5)
  decodes = 0; state.refresh(false)
  assert.ok(decodes > 2, 'uncached excess rows still receive schema checks')
  values.delete(prefix + 'resident'); keys = [...values.keys()]
  state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.word, undefined)
  values.set(prefix + 'resident', row('resident', 'word', 'invalid')); keys = [...values.keys()]
  state.refresh(false)
  assert.equal(state.getSnapshot().recovered, true)
  assert.equal(state.getSnapshot().value.vocab.word, undefined)
  values.set(prefix + 'resident', row('resident', 'word', 'review')); keys = [...values.keys()]
  state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.word, 'review')
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, 5)
})
