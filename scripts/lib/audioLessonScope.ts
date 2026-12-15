import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { AudioSources } from '../../src/lib/audioSources.ts'

type Catalog = {
  lessonDates: string[]
  entries: Array<{ id: string; references: string[] }>
}
export type LessonScope = {
  mode: 'full' | 'incremental'
  reason: string
  dates: string[]
  changedIds: string[]
  reusedIds: string[]
  inheritedSuites?: string[]
}

export function fullLessons(reason: string): LessonScope {
  return { mode: 'full', reason, dates: [], changedIds: [], reusedIds: [] }
}

// Used only for an audio-only delta against an exact successful Pages build.
// The current catalog is generated from that same checkout. Reusing an
// unchanged clip adds a test for its consumer, not for every previous use.
export function audioLessonScope(catalog: Catalog, before: AudioSources, after: AudioSources,
  day: string): LessonScope {
  const known = new Set(catalog.lessonDates)
  const targets = new Set<string>()
  const datesById = new Map<string, Set<string>>()
  const changed = new Set<string>()
  if (!known.size || known.size !== catalog.lessonDates.length ||
      [...known].some(date => !/^\d{4}-\d\d-\d\d$/.test(date))) return fullLessons('invalid calendar')
  if (!before.complete || !after.complete || before.modelVersion !== after.modelVersion ||
    !isDeepStrictEqual(before.voice, after.voice) || !isDeepStrictEqual(before.providers, after.providers)) return fullLessons('profile or provider changed')
  if (Object.keys(before.clips).some(id => !after.clips[id])) return fullLessons('recording removed')
  if (known.has(day)) targets.add(day)
  for (const entry of catalog.entries) {
    if (datesById.has(entry.id) || !entry.references.length) return fullLessons('invalid references')
    const record = after.clips[entry.id]
    if (!record || !/^[0-9a-f]{64}$/.test(record.sha256)) return fullLessons('missing recording')
    const dates = new Set<string>()
    const modified = !isDeepStrictEqual(record, before.clips[entry.id])
    for (const ref of entry.references) {
      const date = /^lesson\/(\d{4}-\d\d-\d\d)\//.exec(ref)?.[1]
      if (!date) {
        if (modified || !/^(live|compound)\//.test(ref)) return fullLessons('non-lesson or unknown change')
        continue
      }
      if (!known.has(date)) return fullLessons('unknown lesson')
      dates.add(date)
      if (modified) targets.add(date)
    }
    if (modified) changed.add(entry.id)
    datesById.set(entry.id, dates)
  }
  for (const [id, clip] of Object.entries(after.clips)) {
    if (!isDeepStrictEqual(before.clips[id], clip) && !datesById.has(id)) return fullLessons('unknown change')
  }
  if (!targets.size || ![...targets].every(date => [...datesById.values()].some(dates => dates.has(date)))) return fullLessons('no lesson target')
  const reusedIds = [...datesById].filter(([id, dates]) => !changed.has(id) &&
    [...dates].some(date => targets.has(date))).map(([id]) => id).sort()
  return { mode: 'incremental', reason: 'audio-only on verified base', dates: [...targets].sort(), changedIds: [...changed].sort(), reusedIds }
}

// Exact, reviewed unrelated browser tests covered by the base Pages run.
// A new file or a single edit restores ordinary coverage automatically.
const unrelated = {
  'tests/indexeddb-learning-admission.spec.ts': '23706e973d6a274740174506bf0d33d17449bbf205bef69f656dfe84cddff3db',
  'tests/indexeddb-migration.spec.ts': 'ab7d0169af12184ac4a11a79664cfec38537ca3e37c3b4c8cfdff45d4695114f',
  'tests/indexeddb-prefix-backup.spec.ts': '61cdc49c75ec7effad3ecfe148630cffba3d3467d9cfcfa620e1fba7ee012f7b',
  'tests/indexeddb-prefix-view.spec.ts': '0748f6c6191ba4ea443aea25263ced69aa5be1026b48cfaae6ab05e94afd5920',
  'tests/indexeddb-prototype.spec.ts': '244db464861b553eaa936d90d262061146fa80e67b0457b5a4269c77e02273c2',
  'tests/indexeddb-session.spec.ts': '320d99e1eff3d99ddf3a32e4e4b7d61390df3d317951802093ae024d4190b1e4',
  'tests/indexeddb-shadow.spec.ts': '0ff8a961a1178b2aab60a7af30f0ed48fa4d4f51137413b621e8e3c00fde4c34',
  'tests/storage-preview.spec.ts': '31ead2fca1b5892ff188079b367585a8498698507134c220eeff0a3cbcc8929b',
  'tests/storage-quota.spec.ts': 'c65f1b4244efd6a00a6d64cacd6382c6e1f39918aea8b18d51e2c42aceffe4ff',
  'tests/storage-scale.spec.ts': 'dcf58d962de36b110d08073575a2a8e58f0caf0b2e05d6f307a819266a8e2310',
  'tests/live-manga.spec.ts': 'a764b4e32934f6fbd2cbb7dd9a95b8fb8b4f73750eff788e31d76af513ec1104',
  'tests/manga-library.spec.ts': '3518b9e3919e10ad6e335964b873c9c1a60842d98c6018a2756ff696783a9ea0',
  'tests/attempt-history-scale.spec.ts': '9144dc404396db101b2d7c9c812cd9f6b7de1e529ae9443aef0e283f48577c21',
  'tests/default-storage.spec.ts': 'c8effe545ac8778d2ceec5a7e41851371d91bba298aee47226a8ef3480fa2b71',
  'tests/progress-sync.spec.ts': 'a415efebfe2e0d155c9c190250f70a2126e7c5f6271c7db36659c5aa9b7faaad'
}

export function inheritedSuites(root: string, plan: LessonScope) {
  if (plan.mode !== 'incremental') return []
  return Object.entries(unrelated).filter(([path, expected]) => {
    const file = join(root, path)
    return existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === expected
  }).map(([path]) => path)
}
