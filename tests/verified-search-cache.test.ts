import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { loadVerifiedSearchAsset, type SearchAssetCache, type SearchCacheRuntime, type VerifiedSearchAsset } from '../src/lib/verifiedSearchCache.ts'
import { isExpiredResource } from '../src/lib/resourceRecovery.ts'

const baseUrl = 'https://example.invalid/n1/'
const url = (version: string) => baseUrl + 'assets/n1-search-index-' + version + '.json'
const sha = (text: string | ArrayBuffer) => createHash('sha256').update(typeof text === 'string' ? text : Buffer.from(text)).digest('hex')
const body = (n: number) => JSON.stringify({ count: n })
const config = (version: string, n: number): VerifiedSearchAsset => ({
  url: url(version), sha256: sha(body(n)), persistent: true, cacheName: 'fixture',
  filename: /^n1-search-index-[A-Za-z0-9_-]+\.json$/, label: 'Lesson search index',
  maxResponseBytes: 1000, maxCacheBytes: 500,
})
const decode = (input: unknown) => {
  if (!input || typeof input !== 'object' || !('count' in input) || typeof input.count !== 'number') throw Error('Invalid fixture schema')
  return input.count
}
function fixture() {
  const entries = new Map<string, Response>()
  let fetches = 0, opens = 0, network = body(1), offline = false, denied = false, full = false, status = 200
  const cache: SearchAssetCache = {
    async match(key) { return entries.get(key)?.clone() },
    async put(key, response) { if (full) throw Error('quota'); entries.set(key, response.clone()) },
    async delete(key) { return entries.delete(typeof key === 'string' ? key : key.url) },
    async keys() { return [...entries.keys()].map(key => new Request(key)) },
  }
  const runtime: SearchCacheRuntime = { baseUrl,
    digest: async bytes => sha(bytes),
    async openCache() { opens++; if (denied) throw Error('denied'); return cache },
    async fetch() { fetches++; if (offline) throw Error('offline'); return new Response(network, { status }) },
  }
  return { runtime, entries, cache, fetches: () => fetches, opens: () => opens,
    network: (text: string, code = 200) => { network = text; status = code },
    offline: () => { offline = true }, deny: () => { denied = true }, quota: () => { full = true } }
}
test('verified same-release bytes are reused offline; older versions are not substituted', async () => {
  const f = fixture()
  assert.equal(await loadVerifiedSearchAsset(config('one', 1), decode, f.runtime), 1)
  f.offline()
  assert.equal(await loadVerifiedSearchAsset(config('one', 1), decode, f.runtime), 1)
  assert.equal(f.fetches(), 1)
  await assert.rejects(loadVerifiedSearchAsset(config('two', 2), decode, f.runtime), /offline/)
  assert.equal(f.fetches(), 2)
})
test('cache corruption and valid-looking wrong network bytes are rejected; correct retry repairs cache', async () => {
  const f = fixture(), asset = config('one', 1)
  await loadVerifiedSearchAsset(asset, decode, f.runtime)
  f.entries.set(asset.url, new Response(body(2)))
  f.network(body(3))
  await assert.rejects(loadVerifiedSearchAsset(asset, decode, f.runtime), /digest or size/)
  assert.equal(f.entries.has(asset.url), false)
  f.network(body(1))
  assert.equal(await loadVerifiedSearchAsset(asset, decode, f.runtime), 1)
  assert.equal(f.entries.has(asset.url), true)
  assert.equal(f.fetches(), 3)
})
test('prune only this application and resource kind; new writes retain at most two versions', async () => {
  const f = fixture()
  const other = 'https://example.invalid/other/assets/n1-search-index-old.json'
  const notes = baseUrl + 'assets/n1-note-search-index-old.json'
  f.entries.set(other, new Response(body(9)))
  f.entries.set(notes, new Response(body(8)))
  for (const n of [1, 2, 3, 4]) {
    f.network(body(n))
    assert.equal(await loadVerifiedSearchAsset(config(String(n), n), decode, f.runtime), n)
  }
  assert.deepEqual([...f.entries.keys()], [other, notes, url('3'), url('4')])
})
test('optional storage denial, quota, missing crypto, dev URL and cross-origin URLs use the network safely', async () => {
  const blocked = fixture(); blocked.deny()
  assert.equal(await loadVerifiedSearchAsset(config('a', 1), decode, blocked.runtime), 1)
  const quota = fixture(); quota.quota()
  assert.equal(await loadVerifiedSearchAsset(config('a', 1), decode, quota.runtime), 1)
  assert.equal(quota.entries.size, 0)
  const insecure = fixture(); insecure.runtime.digest = undefined
  assert.equal(await loadVerifiedSearchAsset(config('a', 1), decode, insecure.runtime), 1)
  assert.equal(insecure.opens(), 0)
  const dev = fixture()
  assert.equal(await loadVerifiedSearchAsset({ ...config('a', 1), persistent: false }, decode, dev.runtime), 1)
  assert.equal(await loadVerifiedSearchAsset({ ...config('a', 1), url: 'https://other.invalid/assets/n1-search-index-a.json' }, decode, dev.runtime), 1)
  assert.equal(dev.opens(), 0)
})
test('wire size, cache size and schema checks remain independent; HTTP expiration is preserved', async () => {
  const f = fixture(), asset = config('a', 1)
  assert.equal(await loadVerifiedSearchAsset({ ...asset, maxCacheBytes: 1 }, decode, f.runtime), 1)
  assert.equal(f.entries.size, 0)
  await assert.rejects(loadVerifiedSearchAsset({ ...asset, maxResponseBytes: 1 }, decode, f.runtime), /digest or size/)
  f.network('{"unexpected":1}')
  await assert.rejects(loadVerifiedSearchAsset({ ...asset, sha256: sha('{"unexpected":1}') }, decode, f.runtime), /schema/)
  assert.equal(f.entries.size, 0)
  f.network('Not found', 404)
  await assert.rejects(loadVerifiedSearchAsset(asset, decode, f.runtime), isExpiredResource)
})

test('a mismatched incremental result falls back to verified full bytes', async () => {
  const f = fixture()
  await loadVerifiedSearchAsset(config('old', 1), decode, f.runtime)
  const asset = { ...config('next', 2), update: { url: baseUrl + 'update.json', apply: () => ({ count: 3 }) } }
  f.network(body(2))
  assert.equal(await loadVerifiedSearchAsset(asset, decode, f.runtime), 2)
  assert.equal(f.fetches(), 3)
  assert.equal(await f.entries.get(asset.url)?.text(), body(2))
})
