import type { Decoded } from './progress.ts'
import { applyOrderedStorageMutations, decodeStorageMutation, stableValue, storageChanges, storageJournalPrefix, type StorageMutation } from './storageMerge.ts'
import { JournalValidationCache } from './journalValidationCache.ts'

export interface StorageLike { readonly length: number; key(index: number): string | null; getItem(key: string): string | null; setItem(key: string, value: string): void }
type Snapshot<T> = { value: T; failed: boolean; recovered: boolean }
type JournalRead = { text: string; mutation: StorageMutation | null }
type RawJournalRow = { name: string; text: string | null }
type ReplayResult<T> = { value: T; recovered: boolean; serialized?: string }
type ExactReplay<T> = { projection: string | null; rows: RawJournalRow[]; result: ReplayResult<T> }
// Exact input equality, not a clock watermark or probabilistic hash.
export const exactReplayBudget = { entries: 12_000, textUnits: 2 * 1024 * 1024 } as const
type ReadCache<T> = {
  projection?: { text: string | null; parsed: Decoded<T> }
  journals: Map<string, JournalRead>
}
// Retain only a bounded subset of parsed journal rows. Storage is still the
// authority: enumerate keys and read the actual bytes on EVERY replay.
export const journalDecodeBudget = { entries: 256, textUnits: 256 * 1024 } as const
class JournalDecodeCache {
  private entries = new Map<string, JournalRead>()
  private units = 0
  get(name: string, text: string) {
    const entry = this.entries.get(name)
    return entry?.text === text ? entry : undefined
  }
  remove(name: string) {
    const entry = this.entries.get(name)
    if (entry) { this.units -= entry.text.length; this.entries.delete(name) }
  }
  remember(name: string, entry: JournalRead) {
    this.remove(name)
    // Prefer the already resident rows over churn in very large histories.
    // Oversized or excess rows still participate fully in the current replay.
    if (this.entries.size >= journalDecodeBudget.entries || this.units + entry.text.length > journalDecodeBudget.textUnits) return
    this.entries.set(name, entry)
    this.units += entry.text.length
  }
  prune(keys: Set<string>) {
    for (const name of this.entries.keys()) if (!keys.has(name)) this.remove(name)
  }
}
const actor = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)
let clock = 0

export function readStorageMutations(storage: StorageLike, key: string): StorageMutation[] {
  return readJournal(scanJournal(storage, key))
}

function scanJournal(storage: StorageLike, key: string): RawJournalRow[] {
  const prefix = storageJournalPrefix(key)
  // Preserve enumeration order, including foreign duplicate mutation IDs.
  const keys: string[] = []
  const length = storage.length
  for (let index = 0; index < length; index++) {
    const name = storage.key(index)
    if (name?.startsWith(prefix)) keys.push(name)
  }
  return keys.map(name => ({ name, text: storage.getItem(name) }))
}

function readJournal(rows: RawJournalRow[], cache?: Map<string, JournalRead>, retained?: JournalDecodeCache, encodings?: WeakMap<StorageMutation, string>): StorageMutation[] {
  const result: StorageMutation[] = []
  if (retained) retained.prune(new Set(rows.map(row => row.name)))
  for (const { name, text } of rows) {
    if (!text) { retained?.remove(name); continue }
    let entry = cache?.get(name)
    if (entry?.text !== text) entry = retained?.get(name, text)
    if (!entry) {
      let mutation: StorageMutation | null = null
      try { mutation = decodeStorageMutation(JSON.parse(text)) } catch { /* An interrupted/foreign journal entry is not a replacement for valid records. */ }
      entry = { text, mutation }
      retained?.remember(name, entry)
    }
    cache?.set(name, entry)
    if (entry.mutation) {
      // The decoded row is immutable and was read from these exact bytes.
      // Reuse the raw identity for schema-validation caching instead of
      // serializing every nonresident row on every changed-input replay.
      encodings?.set(entry.mutation, text)
      result.push(entry.mutation)
    }
  }
  return result
}

/** Exported for isolated tests and for local backup operations; no remote storage. */
export class SharedStorage<T> {
  private snapshot: Snapshot<T>
  private pending: StorageMutation[] = []
  private unloadGuardAttached = false
  private listeners = new Set<() => void>()
  private connections = 0
  private disconnectEvents: (() => void) | undefined
  private rejectedMutations = new Set<string>()
  private checkedMutations = new JournalValidationCache()
  private journalCache = new JournalDecodeCache()
  private encodings = new WeakMap<StorageMutation, string>()
  private exactReplay: ExactReplay<T> | undefined
  private exactReplayEnabled: boolean
  private observeClock: boolean
  readonly key: string
  private initial: T
  private decode: (input: unknown) => Decoded<T>
  private storage: () => StorageLike
  constructor(key: string, initial: T, decode: (input: unknown) => Decoded<T>, storage: () => StorageLike = () => window.localStorage,
    exactReplayEnabled = true, observeClock = true) {
    this.key = key; this.initial = initial; this.decode = decode; this.storage = storage
    // False is used only for the paired reference benchmark and tests.
    this.exactReplayEnabled = exactReplayEnabled
    this.observeClock = observeClock
    this.snapshot = { value: initial, failed: false, recovered: false }
    this.refresh(false)
  }
  // Only operations not yet written to the durable journal require this
  // guard. A failed projection write alone is recoverable from the journal.
  private protectPending = (event: BeforeUnloadEvent) => {
    if (!this.pending.length) return
    event.preventDefault()
    event.returnValue = true
  }
  private updateUnloadGuard() {
    if (typeof window === 'undefined') return
    const needed = this.pending.length > 0
    if (needed === this.unloadGuardAttached) return
    this.unloadGuardAttached = needed
    if (needed) window.addEventListener('beforeunload', this.protectPending)
    else window.removeEventListener('beforeunload', this.protectPending)
  }
  getSnapshot = () => this.snapshot
  /** Detached exact journal payloads for local full-archive export only. */
  pendingJournalPayloads = (): string[] => this.pending.map(row => JSON.stringify(row))
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private publish(next: Snapshot<T>) {
    const previous = this.snapshot
    if (next.failed === previous.failed && next.recovered === previous.recovered &&
      (Object.is(next.value, previous.value) || stableValue(next.value) === stableValue(previous.value))) return
    this.snapshot = next
    this.listeners.forEach(listener => listener())
  }
  private read(storage: StorageLike, cache?: ReadCache<T>): ReplayResult<T> {
    let value = this.initial, recovered = false
    const text = storage.getItem(this.key)
    const rows = scanJournal(storage, this.key)
    const previous = this.exactReplay
    // Re-read EVERY durable key and byte before reuse, including after a write.
    // A newly written projection is not assumed to be an idempotent input.
    if (this.exactReplayEnabled && !this.pending.length && previous &&
      previous.projection === text && previous.rows.length === rows.length &&
      rows.every((row, index) => row.name === previous.rows[index].name && row.text === previous.rows[index].text)) {
      return previous.result
    }
    this.exactReplay = undefined
    if (cache?.projection?.text === text) {
      value = cache.projection.parsed.value; recovered = cache.projection.parsed.recovered
    } else if (text !== null) {
      try { const parsed = this.decode(JSON.parse(text)); value = parsed.value; recovered = parsed.recovered }
      catch { recovered = true }
    }
    if (cache) cache.projection = { text, parsed: { value, recovered } }
    const unique = new Map<string, StorageMutation>()
    for (const mutation of readJournal(rows, cache?.journals, this.journalCache, this.encodings)) unique.set(mutation.id, mutation)
    for (const mutation of this.pending) unique.set(mutation.id, mutation)
    this.checkedMutations.prune(unique)
    // Last value for a duplicate ID wins, with the original stable ordering.
    const mutations = [...unique.values()].sort((a, b) => a.clock - b.clock || a.id.localeCompare(b.id))
    let accepted: StorageMutation[] = []
    const reject = (mutation: StorageMutation) => {
      if (!this.rejectedMutations.has(mutation.id)) recovered = true
      this.rejectedMutations.add(mutation.id)
    }
    const validOn = (base: T, mutation: StorageMutation) => {
      try { return !this.decode(applyOrderedStorageMutations(base, [mutation])).recovered } catch { return false }
    }
    for (const mutation of mutations) {
      const encoded = this.encodings.get(mutation) ?? JSON.stringify(mutation)
      this.encodings.set(mutation, encoded)
      let checked = this.checkedMutations.get(mutation.id, encoded)
      if (!checked) {
        // Most edits affect one item. Validate that small edit against the empty
        // schema once, rather than walking the full saved record per journal row.
        checked = { encoded, valid: validOn(this.initial, mutation) }
        this.checkedMutations.remember(mutation.id, checked)
      }
      if (checked.valid || validOn(applyOrderedStorageMutations(value, accepted), mutation)) accepted.push(mutation)
      else reject(mutation)
    }
    let parsed: Decoded<T>
    try {
      parsed = this.decode(applyOrderedStorageMutations(value, accepted))
      if (parsed.recovered) throw new Error('Context-dependent invalid operation')
    } catch {
      // Generic decoders may have cross-field rules. Rare invalid input takes
      // the slower chronological path, preserving the last valid projection.
      accepted = []
      let probe = value
      for (const mutation of mutations) {
        try {
          const candidate = this.decode(applyOrderedStorageMutations(probe, [mutation]))
          if (candidate.recovered) throw new Error('Invalid learning-record operation')
          probe = candidate.value; accepted.push(mutation)
        } catch { reject(mutation) }
      }
      parsed = this.decode(applyOrderedStorageMutations(value, accepted))
    }
    // A corrupt, later-masked operation must not advance the durable clock.
    if (this.observeClock) for (const mutation of accepted) clock = Math.max(clock, mutation.clock)
    const result: ReplayResult<T> = { value: parsed.value, recovered: recovered || parsed.recovered }
    // Never bypass recovery for rejected/context-invalid operations.
    if (this.exactReplayEnabled && !this.pending.length && !result.recovered &&
      accepted.length === mutations.length && rows.length <= exactReplayBudget.entries) {
      let units = text?.length ?? 0
      for (const row of rows) {
        units += row.name.length + (row.text?.length ?? 0)
        if (units > exactReplayBudget.textUnits) break
      }
      if (units <= exactReplayBudget.textUnits) this.exactReplay = { projection: text, rows, result }
    }
    return result
  }
  refresh = (write = true, forceProbe = false) => this.synchronize(write, forceProbe)
  private synchronize(write: boolean, forceProbe: boolean, cache?: ReadCache<T>) {
    try {
      const storage = this.storage()
      if (write) {
        while (this.pending.length) {
          const next = this.pending[0]
          storage.setItem(storageJournalPrefix(this.key) + next.id, JSON.stringify(next))
          this.pending.shift()
        }
        this.updateUnloadGuard()
      }
      const result = this.read(storage, cache)
      if (write) {
        const serialized = result.serialized ??= JSON.stringify(result.value)
        if (forceProbe || storage.getItem(this.key) !== serialized) storage.setItem(this.key, serialized)
      }
      this.publish({ value: result.value, failed: write ? false : this.snapshot.failed, recovered: this.snapshot.recovered || result.recovered })
    } catch {
      this.exactReplay = undefined
      this.publish({ ...this.snapshot, failed: true })
    }
  }
  update = (next: T | ((previous: T) => T)) => {
    // Diff against what this tab displayed, so a stale tab cannot overwrite an
    // unrelated edit, nor reinterpret a user's visible toggle after a remote edit.
    const desired = typeof next === 'function' ? (next as (previous: T) => T)(this.snapshot.value) : next
    const changes = storageChanges(this.snapshot.value, desired)
    if (!changes.length) return
    // Observe durable clocks without changing the visible-state diff. This also
    // orders a later action correctly after a background tab or clock rollback.
    // Re-read keys and bytes after writing; another tab can append or replace
    // data meanwhile. The transaction cache still guarantees one parse of each
    // unchanged row, even if it exceeds the bounded cross-refresh cache.
    const cache: ReadCache<T> = { journals: new Map() }
    try {
      const observed = this.read(this.storage(), cache)
      if (observed.recovered) this.publish({ ...this.snapshot, recovered: true })
    } catch { this.exactReplay = undefined; /* Retain the action in memory if storage is unavailable. */ }
    clock = Math.max(Date.now() * 1000, clock + 1)
    this.pending.push({ version: 1, id: `${clock.toString(36)}-${actor}`, clock, changes })
    this.updateUnloadGuard()
    this.publish({ ...this.snapshot, value: desired })
    this.synchronize(true, false, cache)
  }
  retry = () => this.refresh(true, true)
  dismiss = () => this.publish({ ...this.snapshot, recovered: false })
  connect = () => {
    this.connections++
    if (this.connections === 1 && typeof window !== 'undefined') {
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === this.key || event.key.startsWith(storageJournalPrefix(this.key))) this.refresh(true)
      }
      const onVisible = () => { if (document.visibilityState === 'visible') this.refresh(true) }
      window.addEventListener('storage', onStorage)
      window.addEventListener('focus', this.retry)
      document.addEventListener('visibilitychange', onVisible)
      this.disconnectEvents = () => {
        window.removeEventListener('storage', onStorage)
        window.removeEventListener('focus', this.retry)
        document.removeEventListener('visibilitychange', onVisible)
      }
      this.refresh(true, true)
    }
    return () => { if (--this.connections === 0) { this.disconnectEvents?.(); this.disconnectEvents = undefined } }
  }
}

const stores = new Map<string, SharedStorage<unknown>>()
export function sharedStorage<T>(key: string, initial: T, decode: (input: unknown) => Decoded<T>): SharedStorage<T> {
  let store = stores.get(key)
  if (!store) { store = new SharedStorage(key, initial, decode) as SharedStorage<unknown>; stores.set(key, store) }
  return store as SharedStorage<T>
}

/** Observe this tab's pending operations without creating or refreshing stores. */
export function pendingStoragePayloads(key: string): string[] {
  return stores.get(key)?.pendingJournalPayloads() ?? []
}

/** Flush only already-captured work in this legacy window before a reload.
 * Never create a new store or redirect an operation to a different engine. */
export function retryLegacyPendingStorage(): number {
  let remaining = 0
  for (const store of stores.values()) {
    if (store.pendingJournalPayloads().length) store.retry()
    remaining += store.pendingJournalPayloads().length
  }
  return remaining
}
export function legacyPendingStorageCount(): number {
  let count = 0
  for (const store of stores.values()) count += store.pendingJournalPayloads().length
  return count
}
