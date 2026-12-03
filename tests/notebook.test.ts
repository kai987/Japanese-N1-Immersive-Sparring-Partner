import test from 'node:test'
import assert from 'node:assert/strict'
import { notebookSeeds } from '../src/data/notebook.ts'
import { decodeNotebook, initialNotebook, notebookEntries, saveNotebookEntry, removeNotebookEntry,
  filterNotebookEntries, notebookKey, type NotebookEntry } from '../src/lib/notebook.ts'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'

const seed = notebookSeeds[0]
const sample: NotebookEntry = { id: 'local-example', kind: 'word', createdOn: '2026-12-03',
  text: '取り組む', reading: 'とりくむ', meaning: '致力于', notes: '' }

test('initial personal notebook keeps original selections and the full original message', () => {
  const entries = notebookEntries(initialNotebook)
  assert.deepEqual(entries.slice(0, 3).map(item => item.text), ['姿', '養う', '認めて'])
  assert.equal(entries.find(item => item.id === 'seed-2026-12-03-interbee')?.text, 'InterBEE に無事多くの方に来ていただいて盛況でした！ ただお一人 Discord に参加されている方で自分がお話できなかった人がいるっぽく、申し訳ないです。')
  const perseverance = entries.find(item => item.id === 'seed-2026-12-03-funbatteru')
  assert.equal(perseverance?.kind, 'sentence')
  assert.equal(perseverance?.text, '自分ができることで踏ん張ってるだけ')
  assert.equal(perseverance?.reading, 'じぶんが できることで ふんばってるだけ')
  assert.equal(filterNotebookEntries(entries, 'sentence', 'ふんばってる')[0]?.id, 'seed-2026-12-03-funbatteru')
  assert.equal(filterNotebookEntries(entries, 'word', '自分ができることで踏ん張ってるだけ').length, 0)
  assert.equal(new Set(entries.map(item => item.id)).size, entries.length)
  assert.equal(filterNotebookEntries(entries, 'word', 'やしなう')[0]?.text, '養う')
  assert.equal(filterNotebookEntries(entries, 'sentence', 'Ｄｉｓｃｏｒｄ 申し訳ない').length, 1)
  assert.equal(filterNotebookEntries(entries, 'word', 'Discord').length, 0)
})

test('save, edit, delete, new repository seeds and recovery preserve independent personal records', () => {
  let state = saveNotebookEntry(initialNotebook, sample)
  state = saveNotebookEntry(state, { ...seed, meaning: '个人补充' })
  assert.throws(() => saveNotebookEntry(state, { ...sample, id: 'local-other', text: '姿' }), /已经收录/)
  state = removeNotebookEntry(state, notebookSeeds[1].id)
  assert.equal(notebookEntries(state).some(item => item.id === notebookSeeds[1].id), false)
  const laterSeed = { ...sample, id: 'seed-future', text: '未来の表現' }
  assert.ok(notebookEntries(state, [...notebookSeeds, laterSeed]).some(item => item.id === laterSeed.id))
  const decoded = decodeNotebook(JSON.parse(JSON.stringify(state)))
  assert.equal(decoded.recovered, false)
  assert.equal(notebookEntries(decoded.value).find(item => item.id === seed.id)?.meaning, '个人补充')
  assert.ok(notebookEntries(decoded.value).some(item => item.id === sample.id))
  const partial = decodeNotebook({ ...state, overrides: { ...state.overrides, broken: 'not JSON' } })
  assert.equal(partial.recovered, true)
  assert.deepEqual(notebookEntries(partial.value), notebookEntries(state))
  assert.deepEqual(notebookEntries(removeNotebookEntry(state, sample.id)).filter(item => item.id === sample.id), [])
})

test('different tabs merge independent note edits and preserve deletions using the existing journal', () => {
  class MemoryStorage implements StorageLike {
    values = new Map<string, string>()
    get length() { return this.values.size }
    key(index: number) { return [...this.values.keys()][index] ?? null }
    getItem(key: string) { return this.values.get(key) ?? null }
    setItem(key: string, value: string) { this.values.set(key, value) }
  }
  const storage = new MemoryStorage()
  const a = new SharedStorage(notebookKey, initialNotebook, decodeNotebook, () => storage)
  const b = new SharedStorage(notebookKey, initialNotebook, decodeNotebook, () => storage)
  a.update(previous => saveNotebookEntry(previous, sample))
  b.update(previous => saveNotebookEntry(previous, { ...seed, notes: '编辑内容' }))
  b.update(previous => removeNotebookEntry(previous, notebookSeeds[1].id))
  a.refresh()
  const entries = notebookEntries(a.getSnapshot().value)
  assert.ok(entries.some(item => item.id === sample.id))
  assert.equal(entries.find(item => item.id === seed.id)?.notes, '编辑内容')
  assert.ok(!entries.some(item => item.id === notebookSeeds[1].id))
  assert.equal(a.getSnapshot().recovered, false)
})
