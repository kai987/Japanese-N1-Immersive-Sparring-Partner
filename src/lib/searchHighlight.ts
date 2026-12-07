export interface SearchRange { start: number; end: number }

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' })
export const normalizeSearchText = (text: string) => text.normalize('NFKC').toLocaleLowerCase('ja-JP').replace(/[\s~～〜]/gu, '')
export const getSearchTerms = (query: string) => [...new Set(query.trim().split(/\s+/u).map(normalizeSearchText).filter(Boolean))]

interface TextProjection {
  normalized: string
  offsets: Uint32Array
  units: number
}

// Cache only immutable projections of original text, not query-specific
// results. Both entry count and total retained string/offset units are
// bounded; unusually large paragraphs are processed without retaining them.
const projectionCache = new Map<string, TextProjection>()
const MAX_PROJECTION_ENTRIES = 128
const MAX_PROJECTION_UNITS = 32_768
const MAX_ENTRY_UNITS = 8_192
let retainedUnits = 0

/** Interleaved UTF-16 start/end offsets avoid one JS object per code unit.
 * The returned buffer is internal to a projection and is never mutated by
 * highlighting. Export the pure builder for reproducible memory benchmarks. */
export function buildTextProjection(text: string): TextProjection {
  let normalized = ''
  const offsets: number[] = []
  for (const { segment, index } of segmenter.segment(text)) {
    const value = normalizeSearchText(segment)
    normalized += value
    for (let indexInValue = 0; indexInValue < value.length; indexInValue++) {
      offsets.push(index, index + segment.length)
    }
  }
  return { normalized, offsets: Uint32Array.from(offsets), units: text.length + normalized.length + offsets.length }
}

function projectText(text: string): TextProjection {
  const cached = projectionCache.get(text)
  if (cached) {
    projectionCache.delete(text)
    projectionCache.set(text, cached)
    return cached
  }
  const projection = buildTextProjection(text)
  const { units } = projection
  if (units <= MAX_ENTRY_UNITS) {
    while (projectionCache.size >= MAX_PROJECTION_ENTRIES || retainedUnits + units > MAX_PROJECTION_UNITS) {
      const oldest = projectionCache.entries().next().value
      if (!oldest) break
      projectionCache.delete(oldest[0])
      retainedUnits -= oldest[1].units
    }
    projectionCache.set(text, projection)
    retainedUnits += units
  }
  return projection
}

/** Search snippets need only the earliest original offset, not every range.
 * A normalized projection's offsets are nondecreasing, so the earliest
 * first occurrence of any term (or the full phrase) is exactly the start
 * of the first merged highlight range. The caller supplies prepared terms. */
export function firstSearchOffset(text: string, terms: readonly string[], phrase: string): number {
  if (!terms.length) return -1
  const { normalized, offsets } = projectText(text)
  let first = -1
  const consider = (term: string) => {
    if (!term) return
    const at = normalized.indexOf(term)
    if (at !== -1 && (first === -1 || at < first)) first = at
  }
  for (const term of terms) {
    consider(term)
    if (first === 0) break
  }
  if (first !== 0 && !terms.includes(phrase)) consider(phrase)
  return first === -1 ? -1 : offsets[first * 2]
}

// Keep original UTF-16 offsets after normalization: ｶﾞ -> ガ and an emoji
// must still highlight whole graphemes in the unmodified learning text.
export function getSearchRanges(text: string, query: string): SearchRange[] {
  const terms = getSearchTerms(query)
  if (!terms.length) return []
  // Keep a complete phrase searchable as one span, even when it contains spaces.
  const phrase = normalizeSearchText(query)
  if (!terms.includes(phrase)) terms.push(phrase)
  const { normalized, offsets } = projectText(text)
  const ranges: SearchRange[] = []
  for (const term of terms) {
    let position = normalized.indexOf(term)
    while (position !== -1) {
      ranges.push({ start: offsets[position * 2], end: offsets[(position + term.length - 1) * 2 + 1] })
      position = normalized.indexOf(term, position + 1)
    }
  }
  const merged: SearchRange[] = []
  for (const range of ranges.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const previous = merged.at(-1)
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}
