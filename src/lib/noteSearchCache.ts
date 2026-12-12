import { decodeProjectNotesIndex, decodeLessonSearchIndex, lessonSearchMaxBytes } from './searchIndexCodec.ts'
import type { LessonSearchIndex, ProjectNotesIndex } from './projectSearch.ts'
import { loadVerifiedSearchAsset } from './verifiedSearchCache.ts'

// Preserve the previously published note cache name and entry format.
export const noteCacheName = 'n1-note-index-v1'
export const lessonCacheName = 'n1-lesson-index-v1'
export const lessonCacheMaxBytes = lessonSearchMaxBytes

export function loadVerifiedNoteSearch(url: string, sha256: string, persistent: boolean): Promise<ProjectNotesIndex> {
  return loadVerifiedSearchAsset({ url, sha256, persistent, cacheName: noteCacheName,
    filename: /^n1-note-search-index-[A-Za-z0-9_-]+\.json$/, label: 'Note search index',
    maxResponseBytes: 2_000_000, maxCacheBytes: 2_000_000 }, decodeProjectNotesIndex)
}

// Historical dictionaries grow at the end, lesson rows at the front.
// The loader verifies the complete result before it can enter the cache.
export function applyLessonUpdate(previous: unknown, patch: unknown) {
  if (!previous || typeof previous !== 'object' || !('version' in previous) || previous.version !== 3 ||
      !patch || typeof patch !== 'object' || !('version' in patch) || patch.version !== 1) {
    throw Error('Unsupported lesson index update')
  }
  const base = previous as Record<string, unknown>
  const delta = patch as Record<string, unknown>
  function merge(key: string, count: unknown, newestFirst = false) {
    const rows = base[key], added = delta[key]
    if (!Array.isArray(rows) || !Array.isArray(added) || typeof count !== 'number' ||
        !Number.isSafeInteger(count) || count < 0 || count > rows.length) throw Error('Invalid lesson index update')
    return newestFirst ? added.concat(rows.slice(rows.length - count)) : rows.slice(0, count).concat(added)
  }
  return { version: 3, strings: merge('strings', delta.keepStrings), texts: merge('texts', delta.keepTexts),
    lessons: merge('lessons', delta.keepLessons, true) }
}

export function loadVerifiedLessonSearch(url: string, sha256: string, persistent: boolean, updateUrl?: string): Promise<LessonSearchIndex> {
  return loadVerifiedSearchAsset({ url, sha256, persistent, cacheName: lessonCacheName,
    update: updateUrl ? { url: updateUrl, apply: applyLessonUpdate } : undefined,
    filename: /^n1-search-index-[A-Za-z0-9_-]+\.json$/, label: 'Lesson search index',
    // Keep the old V2 decoder usable for retained fixtures and comparisons.
    // The build and cache caps share the limit for both study cycles.
    maxResponseBytes: 8_000_000, maxCacheBytes: lessonCacheMaxBytes }, decodeLessonSearchIndex)
}
