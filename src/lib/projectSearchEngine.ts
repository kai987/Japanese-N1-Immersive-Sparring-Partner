import { createProjectSearcher, type LessonSearchIndex, type ProjectNotesIndex, type SearchResultGroup } from './projectSearch.ts'
import { decodeLessonSearchIndex } from './searchIndexCodec.ts'
import { loadVerifiedNoteSearch } from './noteSearchCache.ts'
import { isExpiredResource, ResourceRequestError } from './resourceRecovery.ts'

export type SearchResource = 'lessons' | 'notes'
export type SearchResourceError = 'missing' | 'unavailable'
export type SearchConfig = { lessonUrl: string; noteUrl: string; noteSha256: string; persistentNotes: boolean }
export type SearchCommand = { type: 'load'; resource: SearchResource } |
  { type: 'search'; query: string; limit: 4 | null; lessons: boolean; notes: boolean }
export type SearchReply = { type: 'loaded' } | { type: 'results'; groups: SearchResultGroup[] } |
  { type: 'error'; reason: SearchResourceError }
export type WorkerRequest = { type: 'init'; config: SearchConfig } | { type: 'command'; id: number; command: SearchCommand }
export type WorkerReply = { type: 'ready' } | { type: 'reply'; id: number; reply: SearchReply }

/** Identical implementation in the Worker and the main-thread fallback.
 * The engine owns the decoded indexes; only small search results cross threads. */
export function createProjectSearchEngine(config: SearchConfig) {
  const empty: LessonSearchIndex = []
  const searcher = createProjectSearcher()
  let closed = false
  let lessons: LessonSearchIndex | undefined
  let notes: ProjectNotesIndex | undefined
  let lessonRequest: Promise<void> | undefined
  let noteRequest: Promise<void> | undefined

  const loadLessons = () => lessonRequest ??= fetch(config.lessonUrl, { cache: 'no-cache' }).then(response => {
    if (!response.ok) throw new ResourceRequestError('Lesson search index', response.status)
    return response.json() as Promise<unknown>
  }).then(input => { if (!closed) { lessons = decodeLessonSearchIndex(input); searcher.clear() } }).catch(error => { lessonRequest = undefined; throw error })
  const loadNotes = () => noteRequest ??= loadVerifiedNoteSearch(config.noteUrl, config.noteSha256, config.persistentNotes)
    .then(value => { if (!closed) { notes = value; searcher.clear() } }).catch(error => { noteRequest = undefined; throw error })

  async function execute(command: SearchCommand): Promise<SearchReply> {
    if (closed) return { type: 'error', reason: 'unavailable' }
    try {
      if (command.type === 'load') {
        await (command.resource === 'lessons' ? loadLessons() : loadNotes())
        return closed ? { type: 'error', reason: 'unavailable' } : { type: 'loaded' }
      }
      return { type: 'results', groups: searcher.search(command.query, command.lessons ? lessons ?? empty : empty,
        { limit: command.limit, notes: command.notes ? notes : undefined }) }
    } catch (error) {
      return { type: 'error', reason: isExpiredResource(error) ? 'missing' : 'unavailable' }
    }
  }
  return { execute, close() {
    closed = true
    lessons = undefined; notes = undefined; lessonRequest = undefined; noteRequest = undefined
    searcher.clear()
  } }
}
