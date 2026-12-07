import { decodeProjectNotesIndex, type PackedProjectNotesIndex } from './searchIndexCodec.ts'
import type { ProjectNotesIndex } from './projectSearch.ts'
import { ResourceRequestError } from './resourceRecovery.ts'

export const noteCacheName = 'n1-note-index-v1'
const maxNoteBytes = 2_000_000
const sameHash = async (bytes: ArrayBuffer, expected: string) => {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('') === expected
}

/** Exact-release cache only. A failed read/write never blocks normal network
 * search. Do not store a fallback from a different version or user records. */
export async function loadVerifiedNoteSearch(url: string, sha256: string, persistent: boolean): Promise<ProjectNotesIndex> {
  // Callers pass the release's absolute asset URL. In a Worker there is no
  // document, and its own script directory is not the document base.
  const address = new URL(url, globalThis.location.href)
  const canVerify = !!globalThis.crypto?.subtle
  const canCache = persistent && canVerify && address.origin === location.origin &&
    /^n1-note-search-index-[A-Za-z0-9_-]+\.json$/.test(address.pathname.split('/').at(-1) ?? '') &&
    /^[a-f0-9]{64}$/.test(sha256) && typeof globalThis.caches !== 'undefined'
  async function decode(response: Response) {
    if (!response.ok) throw new ResourceRequestError('Note search index', response.status)
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > maxNoteBytes || (canVerify && !(await sameHash(bytes, sha256)))) throw Error('Invalid note search digest or size')
    const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    return { bytes, value: decodeProjectNotesIndex(input as PackedProjectNotesIndex) }
  }
  let cache: Cache | undefined
  if (canCache) {
    try { cache = await caches.open(noteCacheName) } catch { /* storage disabled */ }
    if (cache) {
      try {
        const saved = await cache.match(address.href)
        if (saved) return (await decode(saved)).value
      } catch {
        try { await cache.delete(address.href) } catch { /* corrupt entry will not be used */ }
      }
    }
  }
  const result = await decode(await fetch(address.href, { cache: 'no-cache' }))
  if (cache) {
    try {
      await cache.put(address.href, new Response(result.bytes, { headers: { 'Content-Type': 'application/json' } }))
      // Keep at most two versions in this application's asset directory.
      // Different projects on the same origin and concurrent old tabs never
      // get another version's bytes, even when a cache entry is evicted.
      const directory = new URL('.', address).href
      const previous = (await cache.keys()).filter(request => request.url !== address.href &&
        new URL('.', request.url).href === directory && /\/n1-note-search-index-[A-Za-z0-9_-]+\.json$/.test(new URL(request.url).pathname))
      await Promise.all(previous.slice(0, Math.max(0, previous.length - 1)).map(request => cache!.delete(request)))
    } catch { /* quota/private browsing: this page still has the verified index */ }
  }
  return result.value
}
