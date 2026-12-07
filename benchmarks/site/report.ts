/** Reporting utilities for measured samples, never a wall-clock release gate. */
export function summarizeSamples(values: readonly number[]) {
  if (!values.length || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Invalid performance samples')
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return { count: sorted.length, min: sorted[0], median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * .95) - 1], max: sorted.at(-1)! }
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function duration(start: unknown, end: unknown): number | null {
  if (typeof start !== 'string' || typeof end !== 'string') return null
  const elapsed = Date.parse(end) - Date.parse(start)
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed / 1000 : null
}
export function completedCiTimings(input: unknown) {
  if (!record(input) || !Array.isArray(input.jobs)) throw new Error('Invalid CI jobs response')
  const jobs = input.jobs.flatMap(value => {
    if (!record(value) || typeof value.name !== 'string' || !/^(build|deploy|browser \(\d+\))$/.test(value.name)
      || value.status !== 'completed' || value.conclusion === 'skipped') return []
    const seconds = duration(value.started_at, value.completed_at)
    if (seconds === null) return []
    return [{ name: value.name, conclusion: value.conclusion, seconds, start: Date.parse(value.started_at as string), end: Date.parse(value.completed_at as string),
      steps: (Array.isArray(value.steps) ? value.steps : []).flatMap(step => {
        if (!record(step) || typeof step.name !== 'string' || step.status !== 'completed' || step.conclusion === 'skipped') return []
        const seconds = duration(step.started_at, step.completed_at)
        return seconds === null ? [] : [{ name: step.name, seconds, conclusion: step.conclusion }]
      }) }]
  })
  // Matrix shards overlap. Never add their durations and call that CI elapsed.
  return { observedSpanSeconds: jobs.length ? (Math.max(...jobs.map(job => job.end)) - Math.min(...jobs.map(job => job.start))) / 1000 : null,
    jobs: jobs.map(({ start: _start, end: _end, ...job }) => job) }
}
export function relativeChange(before: number, after: number) {
  if (![before, after].every(value => Number.isFinite(value) && value >= 0)) throw new Error('Invalid metric comparison')
  return { before, after, delta: after - before, percent: before === 0 ? null : (after - before) / before * 100 }
}


/** Four-mode balanced Latin square: each mode occupies each position once,
 * and each ordered neighboring pair occurs once over the four rounds. */
export function balancedSearchOrder<T>(items: readonly T[], round: number): T[] {
  if (items.length !== 4 || new Set(items).size !== 4 || !Number.isSafeInteger(round) || round < 0) throw Error('Invalid four-mode benchmark order')
  const order = [0, 1, 3, 2]
  return order.map(offset => items[(offset + round) % 4])
}
