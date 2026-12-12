import type { ReadingMode, SectionId } from '../types.ts'
import type { LessonSearchIndex, PreparedField, ProjectNotesIndex } from './projectSearch.ts'
import { normalizeSearchText } from './searchHighlight.ts'

// Build and persistent storage share the cap for the on-demand lesson index.
export const lessonSearchMaxBytes = 7_800_000

type ChunkRow = [section: number, anchor: number, label: number, text: number, priority: number, normalized: number, mode: number | null]
export interface PackedLessonSearchIndexV2 {
  version: 2
  strings: string[]
  lessons: [date: string, day: number, title: number, chunks: ChunkRow[]][]
}

type NormalizedPatch = (number | string)[]
// null = original unchanged; number = full normalized string reference;
// array = lossless copy/skip/literal patch against the original UTF-16 text.
type TextPair = [original: number, normalized: number | null | NormalizedPatch]
type ChunkRowV3 = [section: number, anchor: number, label: number, textPair: number, priority: number, mode: number | null]
export interface PackedLessonSearchIndexV3 {
  version: 3
  strings: string[]
  texts: TextPair[]
  lessons: [date: string, day: number, title: number, chunks: ChunkRowV3[]][]
}
export type PackedLessonSearchIndex = PackedLessonSearchIndexV2 | PackedLessonSearchIndexV3

function stringTable() {
  const strings: string[] = [], ids = new Map<string, number>()
  return { strings, add(text: string) {
    let id = ids.get(text)
    if (id === undefined) { id = strings.length; strings.push(text); ids.set(text, id) }
    return id
  } }
}

/** Identical review text is stored once; normalized fields stay build-prepared. */
export function packLessonSearchIndexV2(index: LessonSearchIndex): PackedLessonSearchIndexV2 {
  const { strings, add } = stringTable()
  return { version: 2, strings, lessons: index.map(({ lesson, chunks }) => [lesson.date, lesson.day, add(lesson.title),
    chunks.map(chunk => [add(chunk.section), add(chunk.anchor), add(chunk.label), add(chunk.text), chunk.priority,
      add(chunk.normalized), chunk.readingMode ? add(chunk.readingMode) : null])]) }
}


// Build-only greedy alignment. No normalization or locale-dependent operation
// is needed to reconstruct this patch on a different browser/Unicode version.
function encodeNormalizedPatch(original: string, normalized: string): NormalizedPatch {
  let i = 0, j = 0, copied = 0
  const patch: NormalizedPatch = []
  const flush = () => { if (copied) { patch.push(copied); copied = 0 } }
  const lookahead = 24
  while (i < original.length && j < normalized.length) {
    if (original[i] === normalized[j]) { copied++; i++; j++; continue }
    flush()
    let match: [number, number] | undefined
    for (let distance = 1; distance <= lookahead && !match; distance++) {
      for (let x = 0; x <= distance; x++) {
        const y = distance - x
        if (i + x >= original.length || j + y >= normalized.length) continue
        let count = 0
        while (count < 4 && original[i + x + count] !== undefined && original[i + x + count] === normalized[j + y + count]) count++
        if (count === 4 || (count > 0 && (i + x + count === original.length || j + y + count === normalized.length))) {
          match = [x, y]; break
        }
      }
    }
    const [skip, insert] = match ?? [Math.min(original.length - i, lookahead), Math.min(normalized.length - j, lookahead)]
    if (skip) patch.push(-skip)
    if (insert) patch.push(normalized.slice(j, j + insert))
    i += skip; j += insert
  }
  flush()
  if (j < normalized.length) patch.push(normalized.slice(j))
  return patch
}

function applyNormalizedPatch(original: string, patch: unknown[]): string {
  let cursor = 0
  const parts: string[] = []
  for (const op of patch) {
    if (typeof op === 'string' && op.length) { parts.push(op); continue }
    if (typeof op !== 'number' || !Number.isSafeInteger(op) || op === 0 || Math.abs(op) > original.length - cursor) throw Error('Invalid search normalization patch')
    if (op > 0) parts.push(original.slice(cursor, cursor + op))
    cursor += Math.abs(op)
  }
  // An unconsumed suffix is deliberately omitted. The encoded normalization
  // can end earlier than its source, e.g. after trimming trailing punctuation.
  return parts.join('')
}

/** V3 preserves both original and build-normalized strings exactly. Pair
 * deduplication also shares compact fields among identical search fragments. */
export function packLessonSearchIndex(index: LessonSearchIndex): PackedLessonSearchIndexV3 {
  return packLessonSearchRelease(index).full
}

export function packLessonSearchRelease(index: LessonSearchIndex) {
  const { strings, add } = stringTable()
  const texts: TextPair[] = []
  const pairs = new Map<string, Map<string, number>>()
  const utf8 = new TextEncoder()
  const bytes = (value: unknown) => utf8.encode(JSON.stringify(value)).byteLength
  function addPair(original: string, normalized: string) {
    let ids = pairs.get(original)
    if (!ids) { ids = new Map(); pairs.set(original, ids) }
    const existing = ids.get(normalized)
    if (existing !== undefined) return existing
    let encoded: TextPair[1] = null
    if (original !== normalized) {
      const patch = encodeNormalizedPatch(original, normalized)
      if (applyNormalizedPatch(original, patch) !== normalized) throw Error('Search normalization patch failed round trip')
      // Use a complete string reference for unusual text where a patch is
      // not smaller. JSON UTF-8 size, not UTF-16 length, determines the choice.
      encoded = bytes(patch) < bytes(normalized) ? patch : add(normalized)
    }
    const id = texts.length
    texts.push([add(original), encoded])
    ids.set(normalized, id)
    return id
  }
  // Allocate dictionary IDs oldest first. Appending a new day then leaves
  // historical rows stable while search still receives newest-first order.
  const recentCount = 7
  const lessons: PackedLessonSearchIndexV3['lessons'] = []
  let keepStrings = 0, keepTexts = 0
  for (let i = index.length - 1; i >= 0; i--) {
    if (i === recentCount - 1) {
      keepStrings = strings.length
      keepTexts = texts.length
    }
    const { lesson, chunks } = index[i]
    lessons.push([lesson.date, lesson.day, add(lesson.title), chunks.map(chunk => [
      add(chunk.section), add(chunk.anchor), add(chunk.label), addPair(chunk.text, chunk.normalized),
      chunk.priority, chunk.readingMode ? add(chunk.readingMode) : null,
    ])])
  }
  const full: PackedLessonSearchIndexV3 = { version: 3, strings, texts, lessons: lessons.reverse() }
  const update = index.length > recentCount ? {
    version: 1, keepLessons: lessons.length - recentCount, keepStrings, keepTexts,
    strings: strings.slice(keepStrings), texts: texts.slice(keepTexts), lessons: lessons.slice(0, recentCount),
  } : undefined
  return { full, update }
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function tableReader(value: unknown) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) throw new Error('Invalid search string table')
  const strings = value as string[]
  return (id: unknown) => {
    if (!Number.isSafeInteger(id) || (id as number) < 0 || (id as number) >= strings.length) throw new Error('Invalid search string reference')
    return strings[id as number]
  }
}

/** Legacy payloads remain readable for retained releases and verification tools. */
export function decodeLessonSearchIndex(value: unknown): LessonSearchIndex {
  if (Array.isArray(value)) {
    if (value.some(row => !isRecord(row) || !isRecord(row.lesson) || typeof row.lesson.date !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(row.lesson.date) || !Number.isSafeInteger(row.lesson.day) || (row.lesson.day as number) < 1
      || typeof row.lesson.title !== 'string' || !Array.isArray(row.chunks)
      || row.chunks.some(chunk => !isRecord(chunk) || ['text', 'normalized', 'compact'].some(key => typeof chunk[key] !== 'string')))) {
      throw new Error('Invalid legacy search index')
    }
    return value as LessonSearchIndex
  }
  if (!isRecord(value) || (value.version !== 2 && value.version !== 3) || !Array.isArray(value.lessons)) throw new Error('Invalid search index')
  const text = tableReader(value.strings)
  const version = value.version
  // Decode every pair once and validate even unused rows before returning a
  // search index. Unlike runtime normalization, this restores exact code units.
  let pairs: { text: string; normalized: string; compact: string }[] | undefined
  if (version === 3) {
    if (!Array.isArray(value.texts)) throw Error('Invalid search text pair table')
    pairs = value.texts.map(row => {
      if (!Array.isArray(row) || row.length !== 2) throw Error('Invalid search text pair')
      const original = text(row[0])
      const normalized = row[1] === null ? original : Array.isArray(row[1]) ? applyNormalizedPatch(original, row[1]) : text(row[1])
      return { text: original, normalized, compact: normalized.replace(/\s+/g, '') }
    })
  }
  const pair = (id: unknown) => {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || !pairs || id >= pairs.length) throw Error('Invalid search text pair reference')
    return pairs[id]
  }
  return value.lessons.map(row => {
    if (!Array.isArray(row) || row.length !== 4 || typeof row[0] !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row[0])
      || !Number.isSafeInteger(row[1]) || row[1] < 1 || !Array.isArray(row[3])) throw new Error('Invalid search lesson')
    return { lesson: { date: row[0], day: row[1], title: text(row[2]) }, chunks: row[3].map((chunk: unknown) => {
      if (!Array.isArray(chunk) || chunk.length !== (version === 3 ? 6 : 7) || !Number.isFinite(chunk[4])) throw new Error('Invalid search chunk')
      const section = text(chunk[0]), modeId = chunk[version === 3 ? 5 : 6], mode = modeId === null ? undefined : text(modeId)
      if (!['today', 'vocabulary', 'grammar', 'immersion', 'reading'].includes(section)
        || (mode !== undefined && !['japanese', 'bilingual', 'analysis'].includes(mode))) throw new Error('Invalid search destination')
      let fields: { text: string; normalized: string; compact: string }
      if (version === 3) fields = pair(chunk[3])
      else {
        const normalized = text(chunk[5])
        fields = { text: text(chunk[3]), normalized, compact: normalized.replace(/\s+/g, '') }
      }
      return { section: section as SectionId, anchor: text(chunk[1]), label: text(chunk[2]), text: fields.text, priority: chunk[4],
        normalized: fields.normalized, compact: fields.compact, ...(mode ? { readingMode: mode as ReadingMode } : {}) }
    }) }
  })
}

type CompoundRow = [id: string, title: number, subtitle: number, entries: [number, number][], fields: number[], searchable: number[], words: number[], heading: number[]]
type LiveRow = [unit: string, date: string, unitTitle: number, group: string, title: number, order: number, fields: number[], words: number[], heading: number[]]
export interface PackedProjectNotesIndex { version: 1; strings: string[]; compounds: CompoundRow[]; live: LiveRow[] }

/** Compact search-only projection; cached independently of the lesson index after first use. */
export function packProjectNotesIndex(notes: ProjectNotesIndex): PackedProjectNotesIndex {
  const { strings, add } = stringTable()
  const refs = (items: PreparedField[]) => items.map(field => add(field.text))
  return { version: 1, strings,
    compounds: notes.compounds.map(item => [item.series.id, add(item.series.title), add(item.series.subtitle),
      item.entries.map(entry => [add(entry.word), add(entry.reading)]), refs(item.fields), refs(item.searchable), refs(item.words), refs(item.title)]),
    live: notes.live.map(item => [item.unit.id, item.unit.date, add(item.unit.title), item.group.id, add(item.group.title), item.order,
      refs(item.fields), refs(item.words), refs(item.title)]) }
}

export function decodeProjectNotesIndex(input: unknown): ProjectNotesIndex {
  if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.compounds) || !Array.isArray(input.live)) throw new Error('Invalid note search index')
  const value = input as unknown as PackedProjectNotesIndex
  const id = (v: unknown) => typeof v === 'string' && v.length > 0
  const list = (v: unknown) => Array.isArray(v) && v.every(Number.isSafeInteger)
  if (value.compounds.some(row => !Array.isArray(row) || row.length !== 8 || !id(row[0]) || !Array.isArray(row[3])
    || row[3].some(pair => !Array.isArray(pair) || pair.length !== 2 || !list(pair)) || ![row[4], row[5], row[6], row[7]].every(list))
    || value.live.some(row => !Array.isArray(row) || row.length !== 9 || !id(row[0]) || !id(row[3]) || typeof row[1] !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(row[1]) || !Number.isSafeInteger(row[5]) || row[5] < 0 || ![row[6], row[7], row[8]].every(list))) throw new Error('Invalid note search rows')
  const text = tableReader(value.strings)
  const fields = new Map<number, PreparedField>()
  const refs = (ids: number[]) => ids.map(id => {
    let field = fields.get(id)
    if (!field) { const original = text(id); field = { text: original, normalized: normalizeSearchText(original) }; fields.set(id, field) }
    return field
  })
  return {
    compounds: value.compounds.map((row, order) => ({ series: { id: row[0], title: text(row[1]), subtitle: text(row[2]) }, order,
      entries: row[3].map(pair => ({ word: text(pair[0]), reading: text(pair[1]) })), fields: refs(row[4]), searchable: refs(row[5]), words: refs(row[6]), title: refs(row[7]) })),
    live: value.live.map(row => ({ unit: { id: row[0], date: row[1], title: text(row[2]) }, group: { id: row[3], title: text(row[4]) },
      order: row[5], fields: refs(row[6]), words: refs(row[7]), title: refs(row[8]) })),
  }
}
