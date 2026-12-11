import { createProjectSearchEngine, type SearchCommand, type SearchConfig, type SearchReply, type SearchResource, type WorkerReply, type WorkerRequest } from './projectSearchEngine.ts'
import type { SearchResultGroup } from './projectSearch.ts'

export interface SearchTransport {
  request(command: SearchCommand): Promise<SearchReply>
  close(): void
}
export type WorkerTransportFactory = (onFailure: () => void) => SearchTransport
export type ResourceState = 'idle' | 'loading' | 'ready' | 'missing' | 'unavailable'
type Query = { query: string; limit: 4 | null }
export interface SearchSnapshot {
  backend: 'idle' | 'worker' | 'main'
  lessons: ResourceState
  notes: ResourceState
  revision: number
  resultKey: string
  errorKey: string
  groups: SearchResultGroup[]
}
const initial = (): SearchSnapshot => ({ backend: 'idle', lessons: 'idle', notes: 'idle', revision: 0, resultKey: '', errorKey: '', groups: [] })
export const searchResultKey = (query: string, limit: 4 | null, revision: number) => JSON.stringify([query, limit, revision])

/** No work is started during React rendering or before the first focus/query. */
export class SearchController {
  private snapshot = initial()
  private listeners = new Set<() => void>()
  private requested = new Set<SearchResource>()
  private transport: SearchTransport | undefined
  private epoch = 0
  private running = false
  private desired: Query = { query: '', limit: 4 }

  private readonly workerFactory?: WorkerTransportFactory
  private readonly localFactory: () => SearchTransport

  constructor(config: SearchConfig, workerFactory?: WorkerTransportFactory,
    localFactory: () => SearchTransport = () => {
      const engine = createProjectSearchEngine(config)
      return { request: command => engine.execute(command), close: () => engine.close() }
    }) {
    this.workerFactory = workerFactory
    this.localFactory = localFactory
  }

  getSnapshot = () => this.snapshot
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish(patch: Partial<SearchSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach(listener => listener())
  }
  private connect() {
    if (this.transport) return
    if (this.workerFactory) {
      const epoch = this.epoch
      try {
        this.transport = this.workerFactory(() => this.fallback(epoch))
        this.publish({ backend: 'worker' })
        return
      } catch { /* unsupported, blocked or unavailable Worker */ }
    }
    this.transport = this.localFactory()
    this.publish({ backend: 'main' })
  }
  private fallback(epoch: number) {
    if (epoch !== this.epoch || this.snapshot.backend !== 'worker') return
    this.epoch++
    this.transport?.close()
    this.transport = this.localFactory()
    this.running = false
    // A destroyed worker no longer owns usable indexes. Restart only the
    // requested resources, retaining exact-version lesson and note cache recovery.
    this.publish({ ...initial(), backend: 'main', revision: this.snapshot.revision + 1 })
    for (const resource of this.requested) this.ensure(resource)
    this.schedule()
  }
  ensure = (resource: SearchResource) => {
    this.requested.add(resource)
    this.connect()
    const current = this.snapshot[resource]
    if (current === 'ready' || current === 'loading') return
    this.publish({ [resource]: 'loading' })
    const epoch = this.epoch, transport = this.transport!
    void transport.request({ type: 'load', resource }).then(reply => {
      if (epoch !== this.epoch) return
      if (reply.type === 'loaded') {
        this.publish({ [resource]: 'ready', revision: this.snapshot.revision + 1, groups: [], resultKey: '', errorKey: '' })
        this.schedule()
      } else this.publish({ [resource]: reply.type === 'error' ? reply.reason : 'unavailable' })
    }).catch(() => {
      if (epoch !== this.epoch) return
      if (this.snapshot.backend === 'worker') this.fallback(epoch)
      else this.publish({ [resource]: 'unavailable' })
    })
  }
  setQuery = (query: string, limit: 4 | null) => {
    if (query === this.desired.query && limit === this.desired.limit) return
    this.desired = { query, limit }
    // The view already hides obsolete keys; release those result objects too.
    if (this.snapshot.groups.length || this.snapshot.resultKey || this.snapshot.errorKey)
      this.publish({ groups: [], resultKey: '', errorKey: '' })
    this.schedule()
  }
  retrySearch = () => { this.publish({ errorKey: '' }); this.schedule() }
  private key() { return searchResultKey(this.desired.query, this.desired.limit, this.snapshot.revision) }
  private schedule() {
    if (this.running || !this.transport || !this.desired.query.trim()) return
    const { lessons, notes, resultKey, errorKey } = this.snapshot
    // Bundled manga titles are usable while the fetched indexes are pending.
    const key = this.key()
    if (resultKey === key || errorKey === key) return
    const epoch = this.epoch
    this.running = true
    // At most one search is in flight. New inputs replace the pending desired
    // query; old replies never publish over a newer query or resource revision.
    void this.transport.request({ type: 'search', ...this.desired, lessons: lessons === 'ready', notes: notes === 'ready' })
      .then(reply => {
        if (epoch !== this.epoch || this.key() !== key || !this.desired.query.trim()) return
        if (reply.type === 'results') this.publish({ resultKey: key, errorKey: '', groups: reply.groups })
        else this.publish({ errorKey: key, groups: [], resultKey: '' })
      }).catch(() => {
        if (epoch !== this.epoch) return
        if (this.snapshot.backend === 'worker') this.fallback(epoch)
        else if (this.key() === key) this.publish({ errorKey: key, resultKey: '', groups: [] })
      }).finally(() => {
        if (epoch !== this.epoch) return
        this.running = false
        this.schedule()
      })
  }
  dispose = () => {
    this.epoch++
    this.transport?.close()
    this.transport = undefined
    this.running = false
    this.requested.clear()
    this.desired = { query: '', limit: 4 }
    this.publish(initial())
  }
}

export function workerSearchTransport(worker: Worker, config: SearchConfig, onFailure: () => void): SearchTransport {
  let closed = false, id = 0
  const pending = new Map<number, { resolve: (reply: SearchReply) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  let startTimer: ReturnType<typeof setTimeout>
  function close() {
    if (closed) return
    closed = true
    clearTimeout(startTimer)
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
    for (const request of pending.values()) {
      clearTimeout(request.timer)
      request.reject(Error('Search Worker disconnected'))
    }
    pending.clear()
  }
  function fail() {
    if (closed) return
    close()
    onFailure()
  }
  worker.onerror = event => { event.preventDefault(); fail() }
  worker.onmessageerror = fail
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const message = event.data
    if (message.type === 'ready') { clearTimeout(startTimer); return }
    if (message.type !== 'reply') { fail(); return }
    const request = pending.get(message.id)
    if (request) {
      clearTimeout(request.timer); pending.delete(message.id); request.resolve(message.reply)
    }
  }
  startTimer = setTimeout(fail, 8_000)
  try { worker.postMessage({ type: 'init', config } satisfies WorkerRequest) }
  catch (error) { close(); throw error }
  return {
    request(command) {
      if (closed) return Promise.reject(Error('Search Worker disconnected'))
      return new Promise((resolve, reject) => {
        const requestId = ++id
        // Allow slow networks for loading; never leave a dead Worker waiting
        // forever. Actual resource HTTP failures are ordinary reply errors.
        const timer = setTimeout(fail, command.type === 'load' ? 60_000 : 15_000)
        pending.set(requestId, { resolve, reject, timer })
        try { worker.postMessage({ type: 'command', id: requestId, command } satisfies WorkerRequest) }
        catch { fail() }
      })
    },
    close,
  }
}
