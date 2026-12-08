import type { ReadingAttempt } from '../types.ts'

export interface StorageChange {
  path: string[]
  kind: 'set' | 'remove' | 'members' | 'attempts'
  value?: unknown
  add?: unknown[]
  remove?: unknown[]
  before?: ReadingAttempt[]
}
export interface StorageMutation { version: 1; id: string; clock: number; changes: StorageChange[] }
export const storageJournalPrefix = (key: string) => `n1-record-journal-v1:${encodeURIComponent(key)}:`
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key)
const stableReplacer = (_key: string, item: unknown) => record(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item
export const stableValue = (value: unknown): string => value === null || typeof value !== 'object' && typeof value !== 'function'
  ? JSON.stringify(value) : JSON.stringify(value, stableReplacer)
const same = (a: unknown, b: unknown) => Object.is(a, b) || stableValue(a) === stableValue(b)
// Ordinary persisted attempts contain exactly two enumerable JSON fields.
// Match stableValue byte for byte; extended legacy metadata and other
// values retain the generic canonical serializer.
export function stableAttemptValue(value: unknown): string {
  if (record(value) && Object.getPrototypeOf(value) === Object.prototype &&
      Object.keys(value).length === 2 && !('toJSON' in value)) {
    // Check descriptors before reading values. Accessor-backed properties
    // must retain the generic serializer's read order and read count.
    const answer = Object.getOwnPropertyDescriptor(value, 'answer')
    const at = Object.getOwnPropertyDescriptor(value, 'at')
    if (answer?.enumerable && at?.enumerable && own(answer, 'value') && own(at, 'value')) {
      const a: unknown = answer.value, t: unknown = at.value
      if (typeof a === 'number' && Number.isInteger(a) && a >= 0 && a < 4 &&
          (t === null || typeof t === 'string')) {
        return '{"answer":' + JSON.stringify(a) + ',"at":' + JSON.stringify(t) + '}'
      }
    }
  }
  return stableValue(value)
}
const counts = (values: unknown[], keyFor = stableValue) => {
  const result = new Map<string, { value: unknown; count: number }>()
  for (const value of values) { const key = keyFor(value), prior = result.get(key); result.set(key, { value, count: (prior?.count ?? 0) + 1 }) }
  return result
}
const addedItems = (before: unknown[], after: unknown[]) => {
  const previous = counts(before), result: unknown[] = []
  for (const [key, item] of counts(after)) for (let n = previous.get(key)?.count ?? 0; n < item.count; n++) result.push(item.value)
  return result
}

/** Capture only the fields the user changed, never a stale tab's entire record. */
export function storageChanges(before: unknown, after: unknown, path: string[] = []): StorageChange[] {
  if (same(before, after)) return []
  if (Array.isArray(before) && Array.isArray(after)) {
    if (path[0] === 'readingAttempts' && path.length === 2) return [{ path, kind: 'attempts', before: before as ReadingAttempt[], add: addedItems(before, after) }]
    return [{ path, kind: 'members', add: addedItems(before, after), remove: addedItems(after, before) }]
  }
  if (record(before) && record(after)) return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => {
    if (!own(after, key)) return [{ path: [...path, key], kind: 'remove' as const }]
    if (!own(before, key)) {
      // Reading history needs append identities even for its first answer.
      if (path[0] === 'readingAttempts' && Array.isArray(after[key])) return storageChanges([], after[key], [...path, key])
      return [{ path: [...path, key], kind: 'set' as const, value: after[key] }]
    }
    return storageChanges(before[key], after[key], [...path, key])
  })
  return [{ path, kind: 'set', value: after }]
}

function at(value: unknown, path: string[]): unknown {
  let current = value
  for (const key of path) { if (!record(current) || !own(current, key)) return undefined; current = current[key] }
  return current
}
function put(value: unknown, path: string[], next: unknown, remove = false, owned = false): unknown {
  const clone = (item: unknown) => item !== null && typeof item === 'object' ? structuredClone(item) : item
  if (!path.length) return owned ? next : clone(next)
  // applyStorageMutations owns a deep clone. Mutate that private projection
  // instead of copying every vocabulary map for every historical operation.
  const result = record(value) ? value : {}
  let parent: Record<string, unknown> = result
  for (const key of path.slice(0, -1)) {
    const child = own(parent, key) && record(parent[key]) ? parent[key] : {}
    if (!own(parent, key) || parent[key] !== child) Object.defineProperty(parent, key, { value: child, enumerable: true, configurable: true, writable: true })
    parent = child
  }
  const key = path.at(-1)!
  if (remove) delete parent[key]
  else Object.defineProperty(parent, key, { value: owned ? next : clone(next), enumerable: true, configurable: true, writable: true })
  return result
}
function sortAttempts(values: unknown[]): ReadingAttempt[] {
  return (values as ReadingAttempt[]).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''))
}

/** Idempotent union used by backup imports; keep legitimate repeated legacy attempts. */
export function mergeAttemptHistory(...histories: ReadingAttempt[][]): ReadingAttempt[] {
  const result = new Map<string, { value: unknown; count: number }>()
  for (const history of histories) for (const [key, item] of counts(history, stableAttemptValue)) {
    if ((result.get(key)?.count ?? 0) < item.count) result.set(key, item)
  }
  return sortAttempts([...result.values()].flatMap(item => Array.from({ length: item.count }, () => item.value)))
}

// Only dense primitive string lists can use the native membership path.
// JSON journals normally contain study dates here; arbitrary/structured
// members keep the original canonical-value and cloning semantics.
function stringsOnly(values: unknown[]): values is string[] {
  for (const value of values) if (typeof value !== 'string') return false
  return true
}

/** A unique append-only journal survives concurrent localStorage read/write races. */
export function applyStorageMutations<T>(base: T, mutations: StorageMutation[]): T {
  const unique = [...new Map(mutations.map(item => [item.id, item])).values()]
    .sort((a, b) => a.clock - b.clock || a.id.localeCompare(b.id))
  return applyOrderedStorageMutations(base, unique)
}

type SignatureSummary = { value: unknown; minimumBefore: number; beforeChanges: number; additions: number }
type AttemptReplayMode = 'auto' | 'reference' | 'numeric'
function referenceAttemptSummary(changes: readonly StorageChange[]) {
  const signatures = new Map<string, SignatureSummary>()
  const signatureFor = (key: string, example: unknown) => {
    let entry = signatures.get(key)
    if (!entry) {
      entry = { value: example, minimumBefore: Infinity, beforeChanges: 0, additions: 0 }
      signatures.set(key, entry)
    }
    return entry
  }
  // Each stored history is counted once. Recounting every history for every
  // distinct attempt makes replay cubic as one question's history grows.
  for (const change of changes) {
    for (const [signature, item] of counts(change.before ?? [], stableAttemptValue)) {
      const entry = signatureFor(signature, item.value)
      entry.minimumBefore = Math.min(entry.minimumBefore, item.count)
      entry.beforeChanges++
    }
    for (const [signature, item] of counts(change.add ?? [], stableAttemptValue)) signatureFor(signature, item.value).additions += item.count
  }
  return signatures
}

// Intern exact canonical signatures to integer IDs once per question.
// Reuse per-group count arrays instead of allocating a Map and one
// object per distinct signature for each historical before list.
// The first group's LAST representative is retained, matching counts()
// even when equivalent object keys have different insertion order.
function numericAttemptSummary(changes: readonly StorageChange[]): [string, SignatureSummary][] {
  const index = new Map<string, number>()
  const keys: string[] = [], values: unknown[] = []
  const minima: number[] = [], beforeChanges: number[] = [], additions: number[] = []
  const firstGroup: number[] = [], epochs: number[] = [], local: number[] = [], touched: number[] = []
  let epoch = 0
  const group = (items: unknown[], before: boolean) => {
    epoch++
    touched.length = 0
    for (const value of items) {
      const signature = stableAttemptValue(value)
      let id = index.get(signature)
      if (id === undefined) {
        id = keys.length
        index.set(signature, id)
        keys.push(signature); values.push(value)
        minima.push(Infinity); beforeChanges.push(0); additions.push(0)
        firstGroup.push(epoch); epochs.push(0); local.push(0)
      }
      if (firstGroup[id] === epoch) values[id] = value
      if (epochs[id] !== epoch) {
        epochs[id] = epoch; local[id] = 1; touched.push(id)
      } else local[id]++
    }
    for (const id of touched) {
      if (before) {
        minima[id] = Math.min(minima[id], local[id])
        beforeChanges[id]++
      } else additions[id] += local[id]
    }
  }
  for (const change of changes) {
    group(change.before ?? [], true)
    group(change.add ?? [], false)
  }
  return keys.map((key, id) => [key, { value: values[id], minimumBefore: minima[id],
    beforeChanges: beforeChanges[id], additions: additions[id] }])
}

/** Internal replay fast path. Input MUST already contain unique IDs in the
 * clock/id order used above. SharedStorage's accepted rows are a subsequence
 * of its sorted unique rows; single-row validation also satisfies this.
 * External/backup callers retain the canonicalizing wrapper above. */
export function applyOrderedStorageMutations<T>(base: T, ordered: readonly StorageMutation[], attemptMode: AttemptReplayMode = 'auto'): T {
  let value: unknown = structuredClone(base)
  const attemptChanges = new Map<string, StorageChange[]>()
  for (const mutation of ordered) for (const change of mutation.changes) {
    if (change.kind === 'attempts') {
      const key = JSON.stringify(change.path), list = attemptChanges.get(key) ?? []
      list.push(change); attemptChanges.set(key, list)
    } else if (change.kind === 'remove') value = put(value, change.path, undefined, true)
    else if (change.kind === 'set') value = put(value, change.path, change.value)
    else {
      const old = at(value, change.path), previous = Array.isArray(old) ? old : []
      const remove = change.remove ?? [], add = change.add ?? []
      if (stringsOnly(previous) && stringsOnly(remove) && stringsOnly(add)) {
        // For strings, canonical JSON equality is exactly string equality.
        // The Set keeps the same order, including remove-then-reinsert.
        const members = new Set(previous)
        for (const item of remove) members.delete(item)
        for (const item of add) members.add(item)
        // This fresh dense array contains no references to journal objects.
        value = put(value, change.path, [...members], false, true)
      } else {
        const members = new Map(previous.map(item => [stableValue(item), item]))
        for (const item of remove) members.delete(stableValue(item))
        for (const item of add) members.set(stableValue(item), item)
        value = put(value, change.path, [...members.values()])
      }
    }
  }
  for (const [key, changes] of attemptChanges) {
    const path = JSON.parse(key) as string[], current = at(value, path), currentCounts = counts(Array.isArray(current) ? current : [], stableAttemptValue)
    const numeric = attemptMode === 'numeric' || (attemptMode === 'auto' && changes.length >= 16)
    const signatures = numeric ? numericAttemptSummary(changes) : referenceAttemptSummary(changes)
    for (const [signature, entry] of signatures) {
      // A signature absent from any earlier projection has a baseline of zero.
      const baseline = entry.beforeChanges === changes.length ? entry.minimumBefore : 0
      const target = Math.max(currentCounts.get(signature)?.count ?? 0, baseline + entry.additions)
      currentCounts.set(signature, { value: currentCounts.get(signature)?.value ?? entry.value, count: target })
    }
    value = put(value, path, sortAttempts([...currentCounts.values()].flatMap(item => Array.from({ length: item.count }, () => item.value))))
  }
  return value as T
}

export function decodeStorageMutation(input: unknown): StorageMutation | null {
  if (!record(input) || input.version !== 1 || typeof input.id !== 'string' || !Number.isSafeInteger(input.clock)
    || !Array.isArray(input.changes)) return null
  for (const change of input.changes) {
    if (!record(change) || !Array.isArray(change.path) || change.path.some(key => typeof key !== 'string')
      || !['set', 'remove', 'members', 'attempts'].includes(String(change.kind))) return null
    if (change.kind === 'set' && (!own(change, 'value') || change.value === undefined)) return null
    if (change.kind === 'remove' && change.path.length === 0) return null
    if (change.kind === 'members' && (!Array.isArray(change.add) || !Array.isArray(change.remove))) return null
    if (change.kind === 'attempts') {
      if (!Array.isArray(change.before) || !Array.isArray(change.add) || change.path[0] !== 'readingAttempts' || change.path.length !== 2) return null
      for (const attempt of [...change.before, ...change.add]) if (!record(attempt) || !Number.isInteger(attempt.answer)
        || Number(attempt.answer) < 0 || Number(attempt.answer) > 3
        || !(attempt.at === null || typeof attempt.at === 'string' && Number.isFinite(Date.parse(attempt.at)))) return null
    }
  }
  return input as unknown as StorageMutation
}
