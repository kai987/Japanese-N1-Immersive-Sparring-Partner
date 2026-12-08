import test from 'node:test'
import assert from 'node:assert/strict'
import { SharedStorage, exactReplayBudget, journalDecodeBudget, type StorageLike } from '../src/lib/sharedStorage.ts'
import { applyOrderedStorageMutations, applyStorageMutations, decodeStorageMutation, stableValue, storageChanges, storageJournalPrefix, type StorageMutation } from '../src/lib/storageMerge.ts'
import { decodeCompleted, decodeProgress, initialProgress } from '../src/lib/progress.ts'
import type { ReadingAttempt, StoredProgress } from '../src/types.ts'

class MemoryStorage implements StorageLike {
  values = new Map<string, string>()
  fail = false
  failProjection = false
  get length() { return this.values.size }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { if (this.fail || (this.failProjection && !key.startsWith('n1-record-journal-v1:'))) throw new Error('Blocked'); this.values.set(key, value) }
}
const mark = (store: SharedStorage<StoredProgress>, id: string, value: 'mastered' | 'review' | 'new') => store.update(previous => ({ ...previous, vocab: { ...previous.vocab, [id]: value } }))

test('stale tabs retain unrelated vocabulary, grammar and completion changes while explicit resets win', () => {
  const storage = new MemoryStorage()
  storage.setItem('progress', JSON.stringify({ vocab: { legacy: 'mastered' }, grammar: {}, readingAnswers: { old: 2 } }))
  const a = new SharedStorage('progress', initialProgress, decodeProgress, () => storage)
  const b = new SharedStorage('progress', initialProgress, decodeProgress, () => storage)
  mark(a, 'first', 'mastered')
  mark(b, 'second', 'review')
  b.update(previous => ({ ...previous, grammar: { ...previous.grammar, grammar: 'mastered' } }))
  a.refresh()
  assert.deepEqual(a.getSnapshot().value.vocab, { legacy: 'mastered', first: 'mastered', second: 'review' })
  assert.equal(a.getSnapshot().value.grammar.grammar, 'mastered')
  assert.deepEqual(a.getSnapshot().value.readingAttempts.old, [{ answer: 2, at: null }])
  mark(a, 'first', 'new')
  b.refresh()
  assert.equal(b.getSnapshot().value.vocab.first, 'new')
  const x = new SharedStorage('completed', {}, decodeCompleted, () => storage)
  const y = new SharedStorage('completed', {}, decodeCompleted, () => storage)
  x.update({ '2026-10-29': true }); y.update({ '2026-10-30': true }); x.update({ '2026-10-29': false })
  y.refresh()
  assert.deepEqual(y.getSnapshot().value, { '2026-10-29': false, '2026-10-30': true })
})

test('a raw projection overwritten by a genuine write race is reconstructed from both unique operations', () => {
  const a = { ...initialProgress, vocab: { a: 'mastered' as const } }, b = { ...initialProgress, vocab: { b: 'review' as const } }
  const operations: StorageMutation[] = [
    { version: 1, id: 'a', clock: 1, changes: storageChanges(initialProgress, a) },
    { version: 1, id: 'b', clock: 1, changes: storageChanges(initialProgress, b) },
  ]
  assert.deepEqual(applyStorageMutations(b, operations).vocab, { a: 'mastered', b: 'review' })
  assert.deepEqual(applyStorageMutations(b, [...operations, ...operations]).vocab, { a: 'mastered', b: 'review' })
})

test('a later stale-tab intent observes durable clocks even when wall-clock time moves backwards', () => {
  const storage = new MemoryStorage(), stale = new SharedStorage('clock', initialProgress, decodeProgress, () => storage)
  const remote = { ...initialProgress, vocab: { shared: 'mastered' as const } }
  const future: StorageMutation = { version: 1, id: 'future-clock', clock: Date.now() * 1000 + 1_000_000, changes: storageChanges(initialProgress, remote) }
  storage.setItem(storageJournalPrefix('clock') + future.id, JSON.stringify(future))
  mark(stale, 'shared', 'review')
  assert.equal(stale.getSnapshot().value.vocab.shared, 'review')
})

test('concurrent answers retain all attempts including equal timestamps and accumulate study dates', () => {
  const storage = new MemoryStorage(), a = new SharedStorage('answers', initialProgress, decodeProgress, () => storage)
  const b = new SharedStorage('answers', initialProgress, decodeProgress, () => storage)
  const answer = (store: SharedStorage<StoredProgress>, chosen: number, date: string) => store.update(previous => ({ ...previous,
    readingAnswers: { ...previous.readingAnswers, q: chosen }, readingAttempts: { ...previous.readingAttempts, q: [...(previous.readingAttempts.q ?? []), { answer: chosen, at: '2026-10-30T02:10:00.000Z' }] },
    studyDates: [...previous.studyDates, date] }))
  answer(a, 0, '2026-10-29'); answer(b, 0, '2026-10-30'); a.refresh()
  assert.equal(a.getSnapshot().value.readingAttempts.q.length, 2)
  assert.deepEqual(a.getSnapshot().value.studyDates, ['2026-10-29', '2026-10-30'])
  answer(a, 2, '2026-10-30'); b.refresh()
  assert.equal(b.getSnapshot().value.readingAnswers.q, 2)
  assert.equal(b.getSnapshot().value.readingAttempts.q.length, 3)
  b.refresh(); a.refresh()
  assert.equal(a.getSnapshot().value.readingAttempts.q.length, 3, 'journal replay is idempotent')
})

test('blocked writes preserve in-memory actions and retry merges changes made by another tab', () => {
  const storage = new MemoryStorage(), a = new SharedStorage('blocked', initialProgress, decodeProgress, () => storage)
  const b = new SharedStorage('blocked', initialProgress, decodeProgress, () => storage)
  storage.fail = true; mark(a, 'unsaved', 'mastered')
  assert.equal(a.getSnapshot().failed, true)
  assert.equal(a.getSnapshot().value.vocab.unsaved, 'mastered')
  storage.fail = false; mark(b, 'other', 'review'); a.retry()
  assert.equal(a.getSnapshot().failed, false)
  assert.deepEqual(a.getSnapshot().value.vocab, { unsaved: 'mastered', other: 'review' })
})

test('a failed projection still leaves a recoverable journal, and stale mounting never saves its initial snapshot', () => {
  const storage = new MemoryStorage(), a = new SharedStorage('projection', initialProgress, decodeProgress, () => storage)
  storage.failProjection = true; mark(a, 'recoverable', 'mastered')
  assert.equal(a.getSnapshot().failed, true)
  assert.ok([...storage.values.keys()].some(key => key.startsWith(storageJournalPrefix('projection'))))
  storage.failProjection = false
  const recovered = new SharedStorage('projection', initialProgress, decodeProgress, () => storage)
  assert.equal(recovered.getSnapshot().value.vocab.recoverable, 'mastered')
  const stale = new SharedStorage('projection', initialProgress, decodeProgress, () => storage)
  mark(recovered, 'later', 'review'); stale.retry()
  assert.deepEqual(stale.getSnapshot().value.vocab, { recoverable: 'mastered', later: 'review' })
})

test('malformed journal entries and damaged records do not discard readable legacy marks', () => {
  const storage = new MemoryStorage()
  storage.setItem('damaged', '{"vocab":{"keep":"mastered","bad":"oops"},"readingAnswers":{"q":2}}')
  storage.setItem(storageJournalPrefix('damaged') + 'broken', '{broken')
  storage.setItem(storageJournalPrefix('damaged') + 'wrong', '{"version":9}')
  const state = new SharedStorage('damaged', initialProgress, decodeProgress, () => storage)
  assert.equal(state.getSnapshot().recovered, true)
  assert.deepEqual(state.getSnapshot().value.vocab, { keep: 'mastered' })
  state.retry(); assert.equal(state.getSnapshot().failed, false)
  state.dismiss(); assert.equal(state.getSnapshot().recovered, false)
  assert.equal(decodeStorageMutation({ version: 1, id: 'bad', clock: 1, changes: [{ path: 'oops', kind: 'set' }] }), null)
})

test('schema-invalid journal operations never erase valid raw marks or independent valid edits on retry', () => {
  const storage = new MemoryStorage()
  const raw = { ...structuredClone(initialProgress), vocab: { keep: 'mastered' as const },
    readingAnswers: { old: 2 }, readingAttempts: { old: [{ answer: 2, at: null }] }, studyDates: ['2026-10-29'] }
  storage.setItem('schema', JSON.stringify(raw))
  const invalid: StorageMutation[] = [
    { version: 1, id: 'invalid-status', clock: 1, changes: [{ path: ['vocab', 'keep'], kind: 'set', value: 'invalid-status' }] },
    { version: 1, id: 'invalid-root', clock: 2, changes: [{ path: [], kind: 'set', value: null }] },
    { version: 1, id: 'invalid-history', clock: 3, changes: [{ path: ['readingAttempts', 'old'], kind: 'set', value: [{ answer: 9, at: null }] }] },
    { version: 1, id: 'invalid-date', clock: 4, changes: [{ path: ['studyDates'], kind: 'members', add: ['2026-02-30'], remove: [] }] },
  ]
  for (const mutation of invalid) storage.setItem(storageJournalPrefix('schema') + mutation.id, JSON.stringify(mutation))
  const valid: StorageMutation = { version: 1, id: 'valid-independent', clock: 5, changes: [{ path: ['grammar', 'other'], kind: 'set', value: 'review' }] }
  storage.setItem(storageJournalPrefix('schema') + valid.id, JSON.stringify(valid))
  const state = new SharedStorage('schema', initialProgress, decodeProgress, () => storage)
  assert.equal(state.getSnapshot().recovered, true)
  assert.deepEqual(state.getSnapshot().value, { ...raw, grammar: { other: 'review' } })
  state.retry()
  assert.deepEqual(JSON.parse(storage.getItem('schema')!), { ...raw, grammar: { other: 'review' } })
  state.dismiss(); state.refresh()
  assert.equal(state.getSnapshot().recovered, false, 'an already rejected operation does not reopen the recovery notice')
  mark(state, 'keep', 'new')
  assert.equal(state.getSnapshot().value.vocab.keep, 'new', 'legitimate later unmark remains possible')
  assert.equal(decodeStorageMutation({ version: 1, id: 'delete-root', clock: 1, changes: [{ path: [], kind: 'remove' }] }), null)
  assert.equal(decodeStorageMutation({ version: 1, id: 'missing-value', clock: 1, changes: [{ path: ['vocab', 'keep'], kind: 'set' }] }), null)
})

test('masked invalid operations are excluded before accepting a later valid value', () => {
  const storage = new MemoryStorage()
  storage.setItem('masked', JSON.stringify({ ...initialProgress, vocab: { keep: 'mastered' } }))
  for (const mutation of [
    { version: 1, id: 'bad-then-hidden', clock: 1, changes: [{ path: ['vocab', 'keep'], kind: 'set', value: 'invalid-status' }] },
    { version: 1, id: 'later-valid', clock: 2, changes: [{ path: ['vocab', 'keep'], kind: 'set', value: 'review' }] },
  ]) storage.setItem(storageJournalPrefix('masked') + mutation.id, JSON.stringify(mutation))
  const state = new SharedStorage('masked', initialProgress, decodeProgress, () => storage)
  assert.equal(state.getSnapshot().value.vocab.keep, 'review')
  assert.equal(state.getSnapshot().recovered, true, 'the invalid operation was rejected, not hidden by bulk decoder repair')
  state.retry()
  assert.equal(JSON.parse(storage.getItem('masked')!).vocab.keep, 'review')
})

test('cached valid journals use one bulk schema check rather than one full-record check per row', () => {
  const storage = new MemoryStorage(), count = 1000
  for (let index = 0; index < count; index++) {
    const mutation: StorageMutation = { version: 1, id: `row-${index}`, clock: index + 1,
      changes: [{ path: ['vocab', `word-${index}`], kind: 'set', value: 'mastered' }] }
    storage.setItem(storageJournalPrefix('large') + mutation.id, JSON.stringify(mutation))
  }
  let decodes = 0
  const decode = (input: unknown) => { decodes++; return decodeProgress(input) }
  const state = new SharedStorage('large', initialProgress, decode, () => storage)
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, count)
  state.retry(); decodes = 0; state.refresh()
  assert.equal(decodes, 2, 'changed projection still requires one raw-value and one combined decode')
  decodes = 0; state.refresh()
  assert.equal(decodes, 0, 'exactly repeated input requires no decoder pass')
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, count)
})

test('projection updates do not mutate raw inputs or journal payloads', () => {
  const base = { groups: { original: 'review' } }
  const mutations: StorageMutation[] = [
    { version: 1, id: 'replace', clock: 1, changes: [{ path: [], kind: 'set', value: { groups: { first: 'mastered' } } }] },
    { version: 1, id: 'extend', clock: 2, changes: [{ path: ['groups', 'second'], kind: 'set', value: 'review' }] },
  ]
  const original = structuredClone({ base, mutations })
  assert.deepEqual(applyStorageMutations(base, mutations), { groups: { first: 'mastered', second: 'review' } })
  assert.deepEqual({ base, mutations }, original)
})

test('explicit field deletion is retained and data keys cannot pollute object prototypes', () => {
  const previous = { groups: { keep: 'mastered', remove: 'review' } }, next = { groups: { keep: 'mastered' } }
  const changes = storageChanges(previous, next)
  const result = applyStorageMutations({ groups: { ...previous.groups, other: 'mastered' } }, [{ version: 1, id: 'delete', clock: 1, changes }])
  assert.deepEqual(result.groups, { keep: 'mastered', other: 'mastered' })
  const safe = applyStorageMutations({}, [{ version: 1, id: 'prototype', clock: 1, changes: [{ path: ['__proto__', 'polluted'], kind: 'set', value: true }] }])
  assert.equal(({} as { polluted?: boolean }).polluted, undefined)
  assert.equal(Object.hasOwn(safe, '__proto__'), true)
})

test('attempt replay preserves repeated legacy answers and equal concurrent appends on every replay', () => {
  const legacy = { answer: 0, at: null }, repeated = { answer: 1, at: '2026-10-30T02:10:00.000Z' }
  const later = { answer: 2, at: '2026-10-30T02:11:00.000Z' }
  const changes = (before: ReadingAttempt[], add: ReadingAttempt[]) => [{ path: ['readingAttempts', 'q'], kind: 'attempts' as const, before, add }]
  const mutations: StorageMutation[] = [
    { version: 1, id: 'tab-a', clock: 1, changes: changes([legacy, legacy], [repeated]) },
    { version: 1, id: 'tab-b', clock: 1, changes: changes([legacy, legacy], [repeated]) },
    { version: 1, id: 'later', clock: 2, changes: changes([legacy, legacy, repeated, repeated], [later]) },
  ]
  const expected = [legacy, legacy, repeated, repeated, later]
  const restored = applyStorageMutations({ readingAttempts: {} as Record<string, ReadingAttempt[]> }, mutations)
  assert.deepEqual(restored.readingAttempts.q, expected)
  assert.deepEqual(applyStorageMutations(restored, [...mutations].reverse()).readingAttempts.q, expected)
  assert.deepEqual(applyStorageMutations(restored, [...mutations, ...mutations]).readingAttempts.q, expected)
})

test('attempt replay work grows with stored history entries rather than repeatedly scanning each signature', () => {
  const count = 100
  let inputReads = 0
  const attempts = Array.from({ length: count }, (_, index): ReadingAttempt => ({
    get answer() { inputReads++; return index % 4 },
    at: new Date(Date.UTC(2026, 9, 30) + index * 1000).toISOString(),
  }))
  const mutations: StorageMutation[] = attempts.map((attempt, index) => ({ version: 1, id: `answer-${index}`, clock: index + 1,
    changes: [{ path: ['readingAttempts', 'q'], kind: 'attempts', before: attempts.slice(0, index), add: [attempt] }] }))
  const result = applyStorageMutations({ readingAttempts: {} as Record<string, ReadingAttempt[]> }, mutations)
  const storedEntries = count * (count + 1) / 2
  assert.ok(inputReads <= storedEntries * 2 + count, `replay visited ${inputReads} attempt values for ${storedEntries} stored entries`)
  assert.equal(result.readingAttempts.q.length, count)
  assert.deepEqual(result.readingAttempts.q.map(attempt => attempt.answer), Array.from({ length: count }, (_, index) => index % 4))
})

test('warm journal rows are not parsed again during update but their bytes are read twice', () => {
  const storage = new MemoryStorage(), count = 100
  for (let index = 0; index < count; index++) {
    const mutation: StorageMutation = { version: 1, id: `cached-${index}`, clock: index + 1,
      changes: [{ path: ['vocab', `word-${index}`], kind: 'set', value: 'mastered' }] }
    storage.setItem(storageJournalPrefix('cache') + mutation.id, JSON.stringify(mutation))
  }
  const state = new SharedStorage('cache', initialProgress, decodeProgress, () => storage)
  const getItem = storage.getItem.bind(storage)
  let existingReads = 0
  storage.getItem = key => { if (key.startsWith(storageJournalPrefix('cache') + 'cached-')) existingReads++; return getItem(key) }
  const parse = JSON.parse
  let parsedJournals = 0
  try {
    JSON.parse = (text, reviver) => {
      if (text.startsWith('{"version":1,"id":')) parsedJournals++
      return parse(text, reviver)
    }
    mark(state, 'new-word', 'review')
  } finally { JSON.parse = parse }
  assert.equal(parsedJournals, 1, 'only the new row needs parsing in a warm small journal')
  assert.equal(existingReads, count * 2, 'the concurrent-writer protection still reads every prior journal twice')
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, count + 1)
  assert.equal(state.getSnapshot().value.vocab['new-word'], 'review')
})

test('an update cache observes appended journals and replaced bytes from a concurrent writer', () => {
  class RacingStorage extends MemoryStorage {
    afterJournalWrite: (() => void) | undefined
    override setItem(key: string, value: string) {
      super.setItem(key, value)
      if (key.startsWith(storageJournalPrefix('race')) && this.afterJournalWrite) {
        const write = this.afterJournalWrite
        this.afterJournalWrite = undefined
        write()
      }
    }
  }
  const storage = new RacingStorage()
  const foreign: StorageMutation = { version: 1, id: 'foreign', clock: 1,
    changes: [{ path: ['vocab', 'foreign'], kind: 'set', value: 'review' }] }
  storage.setItem(storageJournalPrefix('race') + foreign.id, JSON.stringify(foreign))
  const state = new SharedStorage('race', initialProgress, decodeProgress, () => storage)
  storage.afterJournalWrite = () => {
    storage.setItem('race', JSON.stringify({ ...initialProgress, vocab: { legacy: 'mastered' } }))
    storage.setItem(storageJournalPrefix('race') + foreign.id, JSON.stringify({ ...foreign,
      changes: [{ path: ['vocab', 'foreign'], kind: 'set', value: 'mastered' }] }))
    storage.setItem(storageJournalPrefix('race') + 'appended', JSON.stringify({ version: 1, id: 'appended', clock: 2,
      changes: [{ path: ['grammar', 'remote'], kind: 'set', value: 'review' }] }))
  }
  mark(state, 'local', 'review')
  assert.equal(state.getSnapshot().failed, false)
  assert.deepEqual(state.getSnapshot().value.vocab, { legacy: 'mastered', foreign: 'mastered', local: 'review' })
  assert.deepEqual(state.getSnapshot().value.grammar, { remote: 'review' })
  assert.deepEqual(JSON.parse(storage.getItem('race')!), state.getSnapshot().value)
})

test('retained decode cache is bounded; all excess rows still replay and unchanged storage does not notify subscribers', () => {
  const storage = new MemoryStorage(), prefix = storageJournalPrefix('bounded')
  const count = journalDecodeBudget.entries + 64
  for (let i = 0; i < count; i++) {
    const mutation: StorageMutation = { version: 1, id: 'bounded-' + i, clock: i + 1, changes: [{ path: ['vocab', 'word-' + i], kind: 'set', value: 'review' }] }
    storage.setItem(prefix + mutation.id, JSON.stringify(mutation))
  }
  const state = new SharedStorage('bounded', initialProgress, decodeProgress, () => storage)
  state.retry()
  const before = state.getSnapshot()
  let notifications = 0
  const unsubscribe = state.subscribe(() => { notifications++ })
  const parse = JSON.parse
  let parsedRows = 0
  try {
    JSON.parse = (text, reviver) => { if (text.startsWith('{"version":1,"id":')) parsedRows++; return parse(text, reviver) }
    state.refresh()
  } finally { JSON.parse = parse; unsubscribe() }
  assert.equal(parsedRows, count - journalDecodeBudget.entries)
  assert.equal(Object.keys(state.getSnapshot().value.vocab).length, count)
  assert.equal(state.getSnapshot(), before)
  assert.equal(notifications, 0)
})

test('a replaced, deleted or reintroduced journal is read from storage rather than resurrected from memory', () => {
  const storage = new MemoryStorage(), key = 'replace-retained', prefix = storageJournalPrefix(key)
  const make = (value: 'mastered' | 'review' | 'new'): StorageMutation => ({ version: 1, id: 'foreign', clock: 1, changes: [{ path: ['vocab', 'word'], kind: 'set', value }] })
  storage.setItem(prefix + 'foreign', JSON.stringify(make('review')))
  const state = new SharedStorage(key, initialProgress, decodeProgress, () => storage)
  assert.equal(state.getSnapshot().value.vocab.word, 'review')
  storage.setItem(prefix + 'foreign', JSON.stringify(make('mastered')))
  state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.word, 'mastered')
  storage.values.delete(prefix + 'foreign')
  storage.setItem(key, JSON.stringify(initialProgress))
  state.refresh(false)
  assert.deepEqual(state.getSnapshot().value, initialProgress)
  storage.setItem(prefix + 'foreign', JSON.stringify(make('new')))
  state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.word, 'new')
})

test('large uncached rows still use transaction-local reuse and are not silently truncated', () => {
  const storage = new MemoryStorage(), key = 'oversized', prefix = storageJournalPrefix(key)
  const word = 'x'.repeat(journalDecodeBudget.textUnits + 1)
  const mutation: StorageMutation = { version: 1, id: 'large', clock: 1, changes: [{ path: ['vocab', word], kind: 'set', value: 'mastered' }] }
  storage.setItem(prefix + mutation.id, JSON.stringify(mutation))
  const state = new SharedStorage(key, initialProgress, decodeProgress, () => storage, false)
  const parse = JSON.parse
  let parsed = 0
  try {
    JSON.parse = (text, reviver) => { if (text.startsWith('{"version":1,"id":"large"')) parsed++; return parse(text, reviver) }
    state.refresh(false)
    mark(state, 'normal', 'review')
  } finally { JSON.parse = parse }
  assert.equal(parsed, 2, 'oversized row is parsed once per independent operation, not twice per update')
  assert.equal(state.getSnapshot().value.vocab[word], 'mastered')
  assert.equal(state.getSnapshot().value.vocab.normal, 'review')
})


test('exact replay re-reads durable bytes, skips only unchanged work and preserves forced retry', () => {
  const storage = new MemoryStorage(), key = 'exact', prefix = storageJournalPrefix(key)
  const row = (id: string, clock: number, word: string, value: string) =>
    JSON.stringify({ version: 1, id, clock, changes: [{ path: ['vocab', word], kind: 'set', value }] })
  storage.setItem(prefix + 'one', row('one', 1, 'x', 'review'))
  storage.setItem(key, JSON.stringify(initialProgress))
  let decodes = 0
  const decode = (input: unknown) => { decodes++; return decodeProgress(input) }
  const state = new SharedStorage(key, initialProgress, decode, () => storage)
  state.retry(); state.refresh()
  const before = state.getSnapshot()
  let reads = 0, writes = 0
  const get = storage.getItem.bind(storage), set = storage.setItem.bind(storage)
  storage.getItem = name => { if (name.startsWith(prefix)) reads++; return get(name) }
  storage.setItem = (name, value) => { writes++; set(name, value) }
  decodes = 0; state.refresh()
  assert.equal(reads, 1); assert.equal(decodes, 0); assert.equal(writes, 0)
  assert.equal(state.getSnapshot(), before)
  state.retry()
  assert.equal(writes, 1); assert.equal(reads, 2); assert.equal(decodes, 0)
  storage.setItem(prefix + 'one', row('one', 1, 'x', 'mastered'))
  state.refresh(false)
  assert.ok(decodes > 0); assert.equal(state.getSnapshot().value.vocab.x, 'mastered')
  storage.setItem(key, JSON.stringify({ ...initialProgress, vocab: { remote: 'review' } }))
  state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.remote, 'review')
  storage.values.delete(prefix + 'one'); state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.x, undefined)
  storage.setItem(prefix + 'two', row('two', 2, 'new', 'review')); state.refresh(false)
  assert.equal(state.getSnapshot().value.vocab.new, 'review')
})

test('exact replay does not retain over-budget input or bypass rejected recovery', () => {
  const storage = new MemoryStorage(), key = 'exact-limit'
  const large = 'x'.repeat(exactReplayBudget.textUnits)
  storage.setItem(storageJournalPrefix(key) + 'large', JSON.stringify({ version: 1, id: 'large', clock: 1,
    changes: [{ path: ['vocab', large], kind: 'set', value: 'review' }] }))
  let decodes = 0
  const decode = (input: unknown) => { decodes++; return decodeProgress(input) }
  const state = new SharedStorage(key, initialProgress, decode, () => storage)
  decodes = 0; state.refresh(false)
  assert.ok(decodes > 0); assert.equal(state.getSnapshot().value.vocab[large], 'review')
  const bad = new MemoryStorage(), badKey = 'exact-invalid'
  bad.setItem(storageJournalPrefix(badKey) + 'bad', JSON.stringify({ version: 1, id: 'bad', clock: 1,
    changes: [{ path: ['vocab','x'], kind: 'set', value: 'invalid' }] }))
  const recovered = new SharedStorage(badKey, initialProgress, decode, () => bad)
  assert.equal(recovered.getSnapshot().recovered, true)
  recovered.dismiss(); decodes = 0; recovered.refresh(false)
  assert.ok(decodes > 0); assert.equal(recovered.getSnapshot().recovered, false)
  assert.deepEqual(recovered.getSnapshot().value, initialProgress)
})

test('exact replay preserves attempt multiplicity and detects changed duplicate-ID ordering', () => {
  const key = 'exact-parity', prefix = storageJournalPrefix(key), stores = [new MemoryStorage(), new MemoryStorage()]
  const a = new SharedStorage(key, initialProgress, decodeProgress, () => stores[0])
  const b = new SharedStorage(key, initialProgress, decodeProgress, () => stores[1], false)
  const attempt = { answer: 1, at: '2026-10-30T02:10:00.000Z' }
  const row = (id: string, clock: number, changes: StorageMutation['changes']) => JSON.stringify({ version: 1, id, clock, changes })
  const changes: StorageMutation['changes'] = [{ path: ['readingAttempts', 'q'], kind: 'attempts', before: [], add: [attempt] }]
  for (const storage of stores) {
    storage.setItem(prefix + 'a', row('a', 1, changes)); storage.setItem(prefix + 'b', row('b', 1, changes))
  }
  const equal = () => {
    for (const state of [a,b]) { state.refresh(); state.refresh(); state.refresh(false) }
    assert.deepEqual(a.getSnapshot(), b.getSnapshot())
  }
  equal(); assert.equal(a.getSnapshot().value.readingAttempts.q.length, 2)
  for (const storage of stores) {
    storage.setItem(key, JSON.stringify(initialProgress))
    storage.setItem(prefix + 'one', row('duplicate', 2, [{ path: ['vocab', 'word'], kind: 'set', value: 'review' }]))
    storage.setItem(prefix + 'two', row('duplicate', 2, [{ path: ['vocab', 'word'], kind: 'set', value: 'mastered' }]))
  }
  equal(); assert.equal(a.getSnapshot().value.vocab.word, 'mastered')
  for (const storage of stores) {
    const raw = storage.getItem(prefix + 'one')!
    storage.values.delete(prefix + 'one'); storage.setItem(prefix + 'one', raw)
  }
  equal(); assert.equal(a.getSnapshot().value.vocab.word, 'review')
  assert.equal(a.getSnapshot().value.readingAttempts.q.length, 2)
})


test('native string membership agrees with canonical JSON order and does not alias inputs', () => {
  const values = ['2026-09-01', '2026-09-02', '2026-09-01', '', '日本語', '"', '\\', '𠮷']
  const add = ['2026-09-01', '新規', '"', '\u0000'], remove = ['2026-09-01', '', '\\']
  const canonical = new Map(values.map(value => [JSON.stringify(value), value]))
  for (const value of remove) canonical.delete(JSON.stringify(value))
  for (const value of add) canonical.set(JSON.stringify(value), value)
  const base = { dates: values }, rows: StorageMutation[] = [{ version: 1, id: 'strings', clock: 1,
    changes: [{ path: ['dates'], kind: 'members', add, remove }] }]
  const before = structuredClone({ base, rows })
  const result = applyStorageMutations(base, rows)
  assert.deepEqual(result.dates, [...canonical.values()])
  result.dates.push('later')
  assert.deepEqual({ base, rows }, before)
  const replacement: StorageMutation = { version: 1, id: 'replace', clock: 2, changes: [{ path: [], kind: 'set', value: { dates: ['reset'] } }] }
  const after: StorageMutation = { version: 1, id: 'after', clock: 3, changes: [{ path: ['dates'], kind: 'members', add: ['next'], remove: [] }] }
  assert.deepEqual(applyStorageMutations(base, [...rows, replacement, after]), { dates: ['reset', 'next'] })
  // Structured and mixed members still use canonical-value equality.
  const mixed = { values: [{ a: 1, b: 2 }, '1', 1, null, false] }
  const change: StorageMutation = { version: 1, id: 'mixed', clock: 1, changes: [{ path: ['values'], kind: 'members',
    remove: [{ b: 2, a: 1 }, 1], add: [{ c: 3, d: 4 }, '1'] }] }
  assert.deepEqual(applyStorageMutations(mixed, [change]).values, ['1', null, false, { c: 3, d: 4 }])
  for (const value of ['x', '𠮷', '"', '\u0000', 0, -0, NaN, Infinity, true, false, null, undefined]) assert.equal(stableValue(value), JSON.stringify(value))
  assert.equal(stableValue({ b: 2, a: 1 }), '{"a":1,"b":2}')
})

test('raw journal identity never reuses a schema check for changed bytes, even with the same mutation id and clock', () => {
  const storage = new MemoryStorage(), key = 'raw-identity', prefix = storageJournalPrefix(key)
  const payload = (value: string) => ({ version: 1, id: 'same', clock: 1, changes: [{ path: ['vocab', 'word'], kind: 'set', value }] })
  storage.setItem(prefix + 'same', JSON.stringify(payload('review')))
  const state = new SharedStorage(key, initialProgress, decodeProgress, () => storage)
  state.retry(); state.refresh()
  assert.equal(state.getSnapshot().value.vocab.word, 'review')
  storage.setItem(prefix + 'same', JSON.stringify(payload('review'), null, 2))
  state.refresh()
  assert.equal(state.getSnapshot().value.vocab.word, 'review')
  storage.setItem(prefix + 'same', JSON.stringify(payload('invalid')))
  state.refresh()
  assert.equal(state.getSnapshot().recovered, true)
  assert.equal(state.getSnapshot().value.vocab.word, 'review')
  storage.setItem(prefix + 'same', JSON.stringify(payload('mastered')))
  state.refresh()
  assert.equal(state.getSnapshot().value.vocab.word, 'mastered')
})


test('preordered replay preserves canonical deduplication, chronology, attempts and base immutability', () => {
  const attempt = { answer: 1, at: '2026-10-30T02:10:00.000Z' }
  const mutations: StorageMutation[] = [
    { version: 1, id: 'late', clock: 3, changes: [{ path: ['vocab', 'word'], kind: 'set', value: 'mastered' }] },
    { version: 1, id: 'dup', clock: 2, changes: [{ path: ['vocab', 'word'], kind: 'set', value: 'invalid' }] },
    { version: 1, id: 'a', clock: 1, changes: [{ path: ['readingAttempts', 'q'], kind: 'attempts', before: [], add: [attempt] }] },
    { version: 1, id: 'b', clock: 1, changes: [{ path: ['readingAttempts', 'q'], kind: 'attempts', before: [], add: [attempt] }] },
    { version: 1, id: 'dup', clock: 2, changes: [{ path: ['vocab', 'word'], kind: 'set', value: 'review' }] },
    { version: 1, id: 'days', clock: 3, changes: [{ path: ['studyDates'], kind: 'members', remove: [], add: ['2026-10-30'] }] },
  ]
  const original = structuredClone({ base: initialProgress, mutations })
  const ordered = [...new Map(mutations.map(row => [row.id, row])).values()].sort((a, b) => a.clock - b.clock || a.id.localeCompare(b.id))
  const expected = { ...initialProgress, vocab: { word: 'mastered' as const }, readingAttempts: { q: [attempt, attempt] }, studyDates: ['2026-10-30'] }
  assert.deepEqual(applyOrderedStorageMutations(initialProgress, ordered), expected)
  assert.deepEqual(applyStorageMutations(initialProgress, mutations), expected)
  assert.deepEqual({ base: initialProgress, mutations }, original)
})
