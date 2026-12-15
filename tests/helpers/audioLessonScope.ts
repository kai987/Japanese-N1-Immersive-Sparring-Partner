import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inheritedSuites, type LessonScope } from '../../scripts/lib/audioLessonScope.ts'

// Only the worker can opt into the narrower historical loops. A regular test
// invocation or hosted CI must exercise the complete matrix.
function localPlan() {
  const path = process.env.N1_AUDIO_SCOPE_FILE
  if (!path || process.env.GITHUB_ACTIONS === 'true' || process.env.N1_AUDIO_WORKER_E2E !== '1') return undefined
  const bytes = readFileSync(path)
  if (createHash('sha256').update(bytes).digest('hex') !== process.env.N1_AUDIO_SCOPE_HASH) throw new Error('Audio regression plan changed')
  const plan = JSON.parse(bytes.toString()) as LessonScope
  return plan.mode === 'full' ? undefined : plan
}

export function verifiedSuites(root: string) {
  const plan = localPlan()
  if (!plan?.inheritedSuites?.length) return []
  const allowed = new Set(inheritedSuites(root, plan))
  return plan.inheritedSuites.filter(file => allowed.has(file)).map(path => '**/' + path)
}

export function selectedLessons<T extends { date: string }>(all: T[]): T[] {
  const plan = localPlan()
  if (!plan) return all
  const dates = new Set(plan.dates)
  const selected = all.filter(x => dates.has(x.date))
  if (plan.mode !== 'incremental' || !plan.dates.length || selected.length !== dates.size ||
      dates.size !== plan.dates.length) throw new Error('Invalid lesson selection')
  return selected
}
