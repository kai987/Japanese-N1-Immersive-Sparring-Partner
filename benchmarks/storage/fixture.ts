import { initialProgress } from '../../src/lib/progress.ts'
import { storageJournalPrefix, type StorageMutation } from '../../src/lib/storageMerge.ts'
import type { ReadingAttempt, StoredProgress, LearningStatus } from '../../src/types.ts'

export const historySizes = [1000, 5000, 10000] as const
export const ultraHistorySizes = [20000, 50000] as const
/** Repeated learner actions on existing words and questions. Expected
 * state is updated independently of the production replay algorithm. */
export function learningHistory(count: number, key = 'n1-progress') {
  const expected: StoredProgress = structuredClone(initialProgress)
  const entries: [string, string][] = []
  const prefix = storageJournalPrefix(key)
  const statuses: LearningStatus[] = ['review', 'mastered', 'new']
  for (let i = 0; i < count; i++) {
    const id = 'stress-' + i.toString(36), status = statuses[Math.floor(i / 17) % statuses.length]
    let changes: StorageMutation['changes']
    if (i % 20 === 0) {
      const question = 'stress-q-' + (Math.floor(i / 20) % 100)
      const attempt: ReadingAttempt = { answer: Math.floor(i / 20) % 4, at: new Date(Date.UTC(2026, 8, 1) + i * 60_000).toISOString() }
      const before = [...(expected.readingAttempts[question] ?? [])]
      changes = [{ path: ['readingAnswers', question], kind: 'set', value: attempt.answer },
        { path: ['readingAttempts', question], kind: 'attempts', before, add: [attempt] }]
      expected.readingAnswers[question] = attempt.answer
      expected.readingAttempts[question] = [...before, attempt]
    } else if (i % 20 === 1) {
      const date = new Date(Date.UTC(2026, 8, 1) + (Math.floor(i / 20) % 99) * 86_400_000).toISOString().slice(0,10)
      changes = [{ path: ['studyDates'], kind: 'members', add: [date], remove: [] }]
      expected.studyDates = [...new Set([...expected.studyDates, date])].sort()
    } else {
      const field = i % 5 === 0 ? 'grammar' : 'vocab'
      const word = 'stress-' + (i % (field === 'grammar' ? 101 : 503)).toString(36)
      changes = [{ path: [field, word], kind: 'set', value: status }]
      expected[field][word] = status
    }
    const mutation: StorageMutation = { version: 1, id, clock: i + 1, changes }
    entries.push([prefix + id, JSON.stringify(mutation)])
  }
  return { count, entries, expected, journalTextUnits: entries.reduce((n, [k,v]) => n + k.length + v.length, 0),
    attemptCount: Object.values(expected.readingAttempts).reduce((n, values) => n + values.length, 0) }
}
