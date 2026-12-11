import assert from 'node:assert/strict'
import test from 'node:test'
import { SearchController, searchResultKey, type SearchTransport } from '../src/lib/searchController.ts'
import type { SearchCommand, SearchReply } from '../src/lib/projectSearchEngine.ts'

const config = { lessonUrl: 'https://example.invalid/lessons', noteUrl: 'https://example.invalid/notes', lessonSha256: 'b'.repeat(64), noteSha256: 'a'.repeat(64), persistentIndexes: true }
function fake() {
  const requests: { command: SearchCommand; resolve: (reply: SearchReply) => void }[] = []
  let closed = 0
  const transport: SearchTransport = { request(command) { return new Promise(resolve => requests.push({ command, resolve })) }, close() { closed++ } }
  return { transport, requests, closed: () => closed }
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve))
const loaded: SearchReply = { type: 'loaded' }
const result = (id: string): SearchReply => ({ type: 'results', groups: [{ kind: 'compound', label: '复合动词', total: 1,
  results: [{ kind: 'compound', seriesId: id, title: id, label: id, snippet: id }] }] })

test('lazy search coalesces rapid inputs, discards stale query and resource replies and supports clear', async () => {
  const w = fake()
  let started = 0
  const c = new SearchController(config, () => { started++; return w.transport })
  assert.equal(started, 0)
  c.ensure('lessons'); c.ensure('notes'); c.ensure('notes')
  c.setQuery('first', 4)
  assert.equal(started, 1)
  assert.deepEqual(w.requests[2].command, { type: 'search', query: 'first', limit: 4, lessons: false, notes: false })
  const manga: SearchReply = { type: 'results', groups: [{ kind: 'manga', label: '漫画专栏', total: 1,
    results: [{ kind: 'manga', bookId: 'payan-unso', label: 'パーマン', title: 'パーやん運送でアルバイト', snippet: 'パーやん運送でアルバイト' }] }] }
  w.requests[2].resolve(manga); await settle()
  assert.deepEqual(c.getSnapshot().groups, manga.groups)
  w.requests[1].resolve(loaded); await settle()
  assert.deepEqual(w.requests[3].command, { type: 'search', query: 'first', limit: 4, lessons: false, notes: true })
  c.setQuery('intermediate', 4); c.setQuery('latest', 4)
  w.requests[0].resolve(loaded); await settle()
  assert.equal(w.requests.length, 4)
  w.requests[3].resolve(result('old')); await settle()
  assert.equal(c.getSnapshot().groups.length, 0)
  assert.deepEqual(w.requests[4].command, { type: 'search', query: 'latest', limit: 4, lessons: true, notes: true })
  w.requests[4].resolve(result('new')); await settle()
  assert.equal(c.getSnapshot().resultKey, searchResultKey('latest', 4, 2))
  assert.deepEqual(c.getSnapshot().groups, (result('new') as Extract<SearchReply, {type:'results'}>).groups)
  c.setQuery('another', null)
  assert.equal(c.getSnapshot().groups.length, 0, 'obsolete expanded results are released immediately')
  c.setQuery('', 4)
  w.requests[5].resolve(result('stale')); await settle()
  assert.equal(c.getSnapshot().groups.length, 0)
  c.dispose()
  assert.equal(w.closed(), 1)
})

test('resource errors stay independent and Worker failure reloads requested resources in fallback', async () => {
  const w = fake(), local = fake()
  let fail!: () => void
  const c = new SearchController(config, callback => { fail = callback; return w.transport }, () => local.transport)
  c.ensure('lessons'); c.ensure('notes'); c.setQuery('x', 4)
  w.requests[0].resolve({ type: 'error', reason: 'missing' }); w.requests[1].resolve(loaded)
  await settle()
  assert.equal(c.getSnapshot().lessons, 'missing')
  assert.equal(c.getSnapshot().notes, 'ready')
  assert.equal(c.getSnapshot().backend, 'worker')
  c.ensure('lessons')
  assert.equal(w.requests.filter(r => r.command.type === 'load' && r.command.resource === 'lessons').length, 2)
  fail()
  assert.equal(w.closed(), 1)
  assert.equal(c.getSnapshot().backend, 'main')
  assert.equal(local.requests.length, 3)
  w.requests[2].resolve(result('stale worker')); w.requests[3].resolve(loaded)
  local.requests[0].resolve(loaded); local.requests[1].resolve(loaded)
  await settle()
  // An intermediate one-index query may already be running.
  local.requests[2].resolve(result('first local')); await settle()
  if (local.requests[3]) { local.requests[3].resolve(result('both local')); await settle() }
  assert.equal(c.getSnapshot().backend, 'main')
  assert.equal(c.getSnapshot().lessons, 'ready'); assert.equal(c.getSnapshot().notes, 'ready')
  assert.equal(c.getSnapshot().resultKey, searchResultKey('x', 4, c.getSnapshot().revision))
  c.dispose(); assert.equal(local.closed(), 1)
})

test('a constructor failure uses local search and disposal permits a new lazy connection', async () => {
  const local = fake()
  const c = new SearchController(config, () => { throw Error('blocked') }, () => local.transport)
  c.ensure('notes')
  assert.equal(c.getSnapshot().backend, 'main')
  c.dispose()
  assert.equal(c.getSnapshot().backend, 'idle')
  local.requests[0].resolve(loaded); await settle()
  assert.equal(c.getSnapshot().notes, 'idle')
  c.ensure('notes')
  assert.equal(local.requests.length, 2)
  c.dispose()
})
