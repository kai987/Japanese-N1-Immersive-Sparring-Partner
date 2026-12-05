import { notebookWordKeywords } from '../data/notebook-word-keywords.ts'
import type { NotebookEntry } from './notebook.ts'

export interface NotebookUsagePart { text: string; bold: boolean }

/** Render only literal occurrences; never interpret notes as markup or
 * modify the stored text. Prefer the full collocation over a shorter
 * overlapping word, including in conjugated example sentences. */
export function notebookWordUsageParts(entry: NotebookEntry, notes = entry.notes): NotebookUsagePart[] {
  if (!notes) return []
  if (entry.kind !== 'word') return [{ text: notes, bold: false }]
  const curated = Object.hasOwn(notebookWordKeywords, entry.id) ? notebookWordKeywords[entry.id] : undefined
  const terms = [...new Set([
    entry.text.trim(), ...(curated?.sourceText === entry.text ? curated.terms : []),
  ])].filter(term => term && notes.includes(term)).sort((a, b) => b.length - a.length)
  const parts: NotebookUsagePart[] = []
  let cursor = 0
  while (cursor < notes.length) {
    let start = -1
    let selected = ''
    for (const term of terms) {
      const position = notes.indexOf(term, cursor)
      if (position !== -1 && (start === -1 || position < start)) {
        start = position
        selected = term
      }
    }
    if (start === -1) {
      parts.push({ text: notes.slice(cursor), bold: false })
      break
    }
    if (start > cursor) parts.push({ text: notes.slice(cursor, start), bold: false })
    parts.push({ text: selected, bold: true })
    cursor = start + selected.length
  }
  return parts
}
