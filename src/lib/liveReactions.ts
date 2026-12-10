import type { LiveReactionGroup } from '../data/live-reactions.ts'
import type { LiveUnitGroup } from '../data/live-reaction-units.ts'
import { getSearchTerms, normalizeSearchText } from './searchHighlight.ts'
import { getVisibleLiveSource } from './liveSourcePresentation.ts'

export type LiveStatus = 'new' | 'review' | 'mastered'
export interface LiveProgress { version: 1; groups: Record<string, LiveStatus> }
export const liveProgressKey = 'n1-live-reactions-progress-v1'
export const initialLiveProgress: LiveProgress = { version: 1, groups: {} }
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function decodeLiveProgress(input: unknown): { value: LiveProgress; recovered: boolean } {
  if (!isRecord(input) || input.version !== 1 || !isRecord(input.groups)) {
    return { value: initialLiveProgress, recovered: true }
  }
  const valid = Object.entries(input.groups).filter(([, status]) => status === 'new' || status === 'review' || status === 'mastered')
  return {
    value: { version: 1, groups: Object.fromEntries(valid) as Record<string, LiveStatus> },
    recovered: valid.length !== Object.keys(input.groups).length,
  }
}

type SearchableGroup = LiveReactionGroup & Partial<Pick<LiveUnitGroup, 'source'>>
// Published groups are immutable; a replacement object receives a fresh cache.
// Build-time search projection needs only original fields, while the live page
// needs normalized fields only after its first nonempty search.
const preparedGroups = new WeakMap<SearchableGroup, { fields: string[]; normalized?: string[] }>()
function prepareGroup(group: SearchableGroup) {
  let cached = preparedGroups.get(group)
  if (!cached) {
    const source = getVisibleLiveSource(group)
    const fields = [group.title, group.subtitle, ...group.points,
      ...group.entries.flatMap(item => [item.expression, item.reading, item.meaning, item.note ?? '']),
      ...group.examples.flatMap(item => [item.japanese, item.chinese]),
      ...(source ? [source.quote, source.translation] : [])]
    cached = { fields }
    preparedGroups.set(group, cached)
  }
  return cached
}
export function liveGroupSearchFields(group: SearchableGroup): string[] { return prepareGroup(group).fields }
export function matchesLiveGroup(group: LiveReactionGroup, query: string): boolean {
  const terms = getSearchTerms(query)
  if (!terms.length) return true
  const prepared = prepareGroup(group)
  const fields = prepared.normalized ??= prepared.fields.map(normalizeSearchText)
  return terms.every(word => fields.some(text => text.includes(word)))
}
