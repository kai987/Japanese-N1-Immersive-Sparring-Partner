import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import assets from 'virtual:n1-data-assets'
import { SearchController, searchResultKey, workerSearchTransport, type ResourceState } from '../lib/searchController.ts'
import type { SearchConfig, SearchResourceError } from '../lib/projectSearchEngine.ts'
const absolute = (url: string) => new URL(url, document.baseURI).href
const errorOf = (state: ResourceState): SearchResourceError | null => state === 'missing' || state === 'unavailable' ? state : null

export function useProjectSearchEngine(query: string, limit: 4 | null) {
  const [controller] = useState(() => {
    const config: SearchConfig = { lessonUrl: absolute(assets.searchIndex), noteUrl: absolute(assets.noteSearchIndex),
      lessonUpdate: assets.searchUpdate && absolute(assets.searchUpdate),
      lessonSha256: assets.searchIndexSha256, noteSha256: assets.noteSearchSha256, persistentIndexes: import.meta.env.PROD }
    return new SearchController(config, onFailure => workerSearchTransport(
      new Worker(new URL('../workers/projectSearch.worker.ts', import.meta.url), { type: 'module' }), config, onFailure))
  })
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  useEffect(() => controller.dispose, [controller])
  const ensureLessons = useCallback(() => controller.ensure('lessons'), [controller])
  const ensureNotes = useCallback(() => controller.ensure('notes'), [controller])
  useEffect(() => {
    if (query.trim()) { ensureLessons(); ensureNotes() }
  }, [query, ensureLessons, ensureNotes])
  useEffect(() => { controller.setQuery(query, limit) }, [controller, query, limit])
  const key = searchResultKey(query, limit, snapshot.revision)
  const ready = snapshot.resultKey === key, searchFailed = snapshot.errorKey === key
  const lessonIndex = snapshot.lessons === 'ready', noteIndex = snapshot.notes === 'ready'
  return { groups: query.trim() && ready ? snapshot.groups : [], lessonIndex, noteIndex,
    loadError: errorOf(snapshot.lessons), noteError: errorOf(snapshot.notes), computing: !!query.trim() && (lessonIndex || noteIndex) && !ready && !searchFailed,
    searchFailed, ensureLessons, ensureNotes, retrySearch: controller.retrySearch, backend: snapshot.backend }
}
