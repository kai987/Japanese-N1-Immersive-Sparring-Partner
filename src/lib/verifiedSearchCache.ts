import { ResourceRequestError } from './resourceRecovery.ts'

export interface VerifiedSearchAsset {
  url: string
  sha256: string
  persistent: boolean
  cacheName: string
  filename: RegExp
  label: string
  maxResponseBytes: number
  maxCacheBytes: number
  update?: { url: string; apply: (previous: unknown, patch: unknown) => unknown }
}

export interface SearchAssetCache {
  match(url: string): Promise<Response | undefined>
  put(url: string, response: Response): Promise<void>
  delete(url: string | Request): Promise<boolean>
  keys(): Promise<readonly Request[]>
}

export interface SearchCacheRuntime {
  baseUrl: string
  digest?: (bytes: ArrayBuffer) => Promise<string>
  openCache: (name: string) => Promise<SearchAssetCache>
  fetch: (url: string, options: RequestInit) => Promise<Response>
}

function browserRuntime(): SearchCacheRuntime {
  const subtle = globalThis.crypto?.subtle
  return {
    baseUrl: globalThis.location.href,
    digest: subtle ? async bytes => {
      const hash = await subtle.digest('SHA-256', bytes)
      return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('')
    } : undefined,
    // Accessing Cache Storage can itself throw in restricted contexts.
    openCache: async name => globalThis.caches.open(name),
    fetch: (url, options) => fetch(url, options),
  }
}

/** Use only the exact release's verified public data. Persistence is optional;
 * no query, progress or other learner state is written here. Both the Worker
 * and main-thread fallback use this same loader. */
export async function loadVerifiedSearchAsset<T>(asset: VerifiedSearchAsset, decode: (input: unknown) => T,
  runtime: SearchCacheRuntime = browserRuntime()): Promise<T> {
  const address = new URL(asset.url, runtime.baseUrl)
  const correctName = (url: URL) => asset.filename.test(url.pathname.split('/').at(-1) ?? '')
  const digest = runtime.digest
  const canCache = asset.persistent && !!digest && address.origin === new URL(runtime.baseUrl).origin &&
    correctName(address) && /^[a-f0-9]{64}$/.test(asset.sha256)

  async function read(response: Response, limit: number) {
    if (!response.ok) throw new ResourceRequestError(asset.label, response.status)
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > limit || (digest && await digest(bytes) !== asset.sha256))
      throw Error('Invalid ' + asset.label + ' digest or size')
    const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    return { bytes, value: decode(input) }
  }

  let cache: SearchAssetCache | undefined
  if (canCache) {
    try { cache = await runtime.openCache(asset.cacheName) } catch { /* denied or unavailable */ }
    if (cache) {
      try {
        const saved = await cache.match(address.href)
        if (saved) return (await read(saved, asset.maxCacheBytes)).value
      } catch {
        // A malformed, wrong-release or oversized cached object must never
        // be rendered as a valid result. Recover only from the real asset.
        try { await cache.delete(address.href) } catch { /* optional cache */ }
      }
    }
  }

  // A patch is only a bandwidth optimization. Validate the reconstructed
  // bytes against the same pinned digest as a full download before decoding.
  async function tryUpdate() {
    if (!asset.update || !cache || !digest) return
    try {
      const directory = new URL('.', address).href
      const previous = [...await cache.keys()].reverse().find(request => {
        const url = new URL(request.url)
        return url.href !== address.href && new URL('.', url).href === directory && correctName(url)
      })
      if (!previous) return
      const saved = await cache.match(previous.url)
      if (!saved?.ok) return
      const patch = await runtime.fetch(asset.update.url, { cache: 'no-cache' })
      if (!patch.ok) return
      const [base, delta] = await Promise.all([saved.arrayBuffer(), patch.arrayBuffer()])
      if (base.byteLength > asset.maxCacheBytes || delta.byteLength > asset.maxResponseBytes) return
      const parse = (data: ArrayBuffer) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
      const merged = asset.update.apply(parse(base), parse(delta))
      return await read(new Response(JSON.stringify(merged)), asset.maxResponseBytes)
    } catch {
      // Old codec, stale history, failed patch, or cache eviction.
      return undefined
    }
  }

  const result = await tryUpdate() ?? await read(await runtime.fetch(address.href, { cache: 'no-cache' }), asset.maxResponseBytes)
  if (cache && result.bytes.byteLength <= asset.maxCacheBytes) {
    try {
      await cache.put(address.href, new Response(result.bytes, { headers: { 'Content-Type': 'application/json' } }))
      // At most two entries of this kind per application asset directory
      // after a successful write. Concurrent tabs may evict each other;
      // exact URL and digest checks still prevent stale results.
      const directory = new URL('.', address).href
      const previous = (await cache.keys()).filter(request => request.url !== address.href &&
        new URL('.', request.url).href === directory && correctName(new URL(request.url)))
      for (const request of previous.slice(0, Math.max(0, previous.length - 1))) await cache.delete(request)
    } catch { /* quota, eviction or storage blocking does not discard valid data */ }
  }
  return result.value
}
