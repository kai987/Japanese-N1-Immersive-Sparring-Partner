import { notebookSeeds } from '../data/notebook.ts'
import { notebookSentenceAnalyses } from '../data/notebook-sentence-analyses.ts'
import type { NotebookEntry } from './notebook.ts'

export interface NotebookSentenceAnalysis {
  id: string
  sourceText: string
  vocabulary: readonly { word: string; reading: string; meaning: string }[]
  grammar: readonly {
    title: string
    excerpt: string
    translation: string
    explanation: string
    examples: readonly { japanese: string; chinese: string }[]
    comparison?: { headers: readonly string[]; rows: readonly (readonly string[])[] }
    extension?: string
  }[]
  structure: readonly { japanese: string; chinese: string; role: string }[]
  formal: { context: string; japanese: string; chinese: string }
  register: string
}

const analyses = new Map(notebookSentenceAnalyses.map(analysis => [analysis.id, analysis]))
const originals = new Map(notebookSeeds.map(seed => [seed.id, seed]))

/** Do not attach an explanation of old wording to a locally rewritten note. */
export function getNotebookSentenceAnalysis(entry: NotebookEntry): NotebookSentenceAnalysis | undefined {
  const analysis = analyses.get(entry.id)
  return entry.kind === 'sentence' && analysis?.sourceText === entry.text ? analysis : undefined
}

/** Old seed notes remain editable. Avoid repeating them below the expanded
 * analysis, but show personal changes verbatim, including legacy overrides. */
export function getNotebookVisibleNotes(entry: NotebookEntry): string {
  if (getNotebookSentenceAnalysis(entry) && entry.notes === originals.get(entry.id)?.notes) return ''
  return entry.notes
}

export function notebookAnalysisSearchFields(entry: NotebookEntry): string[] {
  const a = getNotebookSentenceAnalysis(entry)
  if (!a) return []
  return [
    ...a.vocabulary.flatMap(item => [item.word, item.reading, item.meaning]),
    ...a.grammar.flatMap(item => [item.title, item.excerpt, item.translation, item.explanation,
      ...item.examples.flatMap(example => [example.japanese, example.chinese]),
      ...(item.comparison?.headers ?? []), ...(item.comparison?.rows.flat() ?? []), item.extension ?? '']),
    ...a.structure.flatMap(item => [item.japanese, item.chinese, item.role]),
    a.formal.context, a.formal.japanese, a.formal.chinese, a.register,
  ]
}
