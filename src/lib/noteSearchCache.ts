import { decodeProjectNotesIndex, decodeLessonSearchIndex } from './searchIndexCodec.ts'
import type { LessonSearchIndex, ProjectNotesIndex } from './projectSearch.ts'
import { loadVerifiedSearchAsset } from './verifiedSearchCache.ts'

// Preserve the previously published note cache name and entry format.
export const noteCacheName = 'n1-note-index-v1'
export const lessonCacheName = 'n1-lesson-index-v1'
export const lessonCacheMaxBytes = 6_000_000

export function loadVerifiedNoteSearch(url: string, sha256: string, persistent: boolean): Promise<ProjectNotesIndex> {
  return loadVerifiedSearchAsset({ url, sha256, persistent, cacheName: noteCacheName,
    filename: /^n1-note-search-index-[A-Za-z0-9_-]+\.json$/, label: 'Note search index',
    maxResponseBytes: 2_000_000, maxCacheBytes: 2_000_000 }, decodeProjectNotesIndex)
}

export function loadVerifiedLessonSearch(url: string, sha256: string, persistent: boolean): Promise<LessonSearchIndex> {
  return loadVerifiedSearchAsset({ url, sha256, persistent, cacheName: lessonCacheName,
    filename: /^n1-search-index-[A-Za-z0-9_-]+\.json$/, label: 'Lesson search index',
    // Keep the old V2 decoder usable for retained fixtures and comparisons.
    // The current V3 build budget and persistent storage limit are both 6 MB.
    maxResponseBytes: 8_000_000, maxCacheBytes: lessonCacheMaxBytes }, decodeLessonSearchIndex)
}
