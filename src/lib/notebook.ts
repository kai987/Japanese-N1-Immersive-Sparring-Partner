import { notebookSeeds } from '../data/notebook.ts'
import { isDate, isRecord, type Decoded } from './progress.ts'
import { getSearchTerms, normalizeSearchText } from './searchHighlight.ts'
import { getNotebookVisibleNotes, notebookAnalysisSearchFields } from './notebookSentenceAnalysis.ts'

export const notebookKey = 'n1-notebook-v1'
export type NotebookKind = 'word' | 'sentence'
export interface NotebookDraft {
  kind: NotebookKind
  text: string
  reading: string
  meaning: string
  notes: string
}
export interface NotebookEntry extends NotebookDraft { id: string; createdOn: string }

// A note is one atomic JSON value in the shared storage journal. Different
// entries merge across tabs; edits to the same note cannot mix half-records.
// Null is a deletion marker, including for repository-supplied seed notes.
export interface NotebookState { version: 1; overrides: Record<string, string | null> }
export const initialNotebook: NotebookState = { version: 1, overrides: {} }
export const notebookLimits = { text: 4000, reading: 4000, meaning: 4000, notes: 8000 } as const
const fields = Object.keys(notebookLimits) as (keyof typeof notebookLimits)[]
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 100
const isEntry = (input: unknown): input is NotebookEntry => isRecord(input)
  && validId(input.id) && isDate(input.createdOn)
  && (input.kind === 'word' || input.kind === 'sentence')
  && typeof input.text === 'string' && !!input.text.trim()
  && fields.every(field => typeof input[field] === 'string' && (input[field] as string).length <= notebookLimits[field])

function parseEntry(raw: string, id: string): NotebookEntry | null {
  try {
    const item: unknown = JSON.parse(raw)
    if (!isEntry(item) || item.id !== id) return null
    return item
  } catch { return null }
}

export function decodeNotebook(input: unknown): Decoded<NotebookState> {
  if (!isRecord(input) || input.version !== 1 || !isRecord(input.overrides)) return { value: initialNotebook, recovered: true }
  const overrides: [string, string | null][] = []
  let recovered = false
  for (const [id, raw] of Object.entries(input.overrides)) {
    if (validId(id) && (raw === null || (typeof raw === 'string' && parseEntry(raw, id)))) overrides.push([id, raw])
    else recovered = true
  }
  return { value: { version: 1, overrides: Object.fromEntries(overrides) }, recovered }
}

export function notebookEntries(state: NotebookState, seeds: readonly NotebookEntry[] = notebookSeeds): NotebookEntry[] {
  const custom = Object.entries(state.overrides).filter(([id]) => !seeds.some(seed => seed.id === id))
    .flatMap(([id, raw]) => raw === null ? [] : (parseEntry(raw, id) ? [parseEntry(raw, id)!] : []))
    .sort((a, b) => b.createdOn.localeCompare(a.createdOn))
  const initial = seeds.flatMap(seed => {
    if (!Object.hasOwn(state.overrides, seed.id)) return [seed]
    const raw = state.overrides[seed.id]
    return raw === null ? [] : (parseEntry(raw, seed.id) ? [parseEntry(raw, seed.id)!] : [])
  })
  return [...custom, ...initial]
}

export function saveNotebookEntry(state: NotebookState, entry: NotebookEntry): NotebookState {
  if (!isEntry(entry)) throw new Error('请填写有效的日语词句。')
  const normalized = normalizeSearchText(entry.text)
  if (!normalized) throw new Error('请输入词句。')
  if (notebookEntries(state).some(item => item.id !== entry.id && normalizeSearchText(item.text) === normalized)) {
    throw new Error('记事本中已经收录了这条词句，请直接编辑原记录。')
  }
  return { version: 1, overrides: { ...state.overrides, [entry.id]: JSON.stringify(entry) } }
}

export function removeNotebookEntry(state: NotebookState, id: string): NotebookState {
  if (!validId(id)) return state
  return { version: 1, overrides: { ...state.overrides, [id]: null } }
}

export function filterNotebookEntries(entries: readonly NotebookEntry[], kind: NotebookKind | 'all', query: string): NotebookEntry[] {
  const terms = getSearchTerms(query)
  return entries.filter(entry => {
    if (kind !== 'all' && entry.kind !== kind) return false
    const haystack = normalizeSearchText([entry.text, entry.reading, entry.meaning, getNotebookVisibleNotes(entry), ...notebookAnalysisSearchFields(entry)].join(' '))
    return terms.every(term => haystack.includes(term))
  })
}

export const notebookKindLabels: Record<NotebookKind, string> = { word: '词汇', sentence: '句子' }
