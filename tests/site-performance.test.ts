import assert from 'node:assert/strict'
import test from 'node:test'
import { completedCiTimings, relativeChange, summarizeSamples } from '../benchmarks/site/report.ts'

test('performance summary keeps actual sample count and nearest-rank p95', () => {
  const input = [8, 1, 6, 3, 4]
  assert.deepEqual(summarizeSamples(input), { count: 5, min: 1, median: 4, p95: 8, max: 8 })
  assert.deepEqual(input, [8, 1, 6, 3, 4])
  assert.equal(summarizeSamples([3, 1]).median, 2)
  for (const bad of [[], [NaN], [-1], [Infinity]]) assert.throws(() => summarizeSamples(bad), /Invalid performance samples/)
})

test('CI reporting separates parallel browser jobs and skips unfinished or skipped work', () => {
  const job = (name: string, from: string, to: string, conclusion = 'success') => ({ name, status: 'completed', conclusion,
    started_at: '2026-12-07T00:' + from + 'Z', completed_at: '2026-12-07T00:' + to + 'Z',
    steps: [{ name: 'Run', status: 'completed', conclusion, started_at: '2026-12-07T00:' + from + 'Z', completed_at: '2026-12-07T00:' + to + 'Z' }] })
  const report = completedCiTimings({ jobs: [job('build', '00:00', '00:20'), job('browser (1)', '00:21', '01:00'),
    job('browser (2)', '00:21', '01:10'), job('deploy', '01:10', '01:11', 'skipped'), job('performance', '01:10', '02:30'),
    { ...job('browser (3)', '00:21', '01:40'), status: 'in_progress' }] })
  assert.equal(report.observedSpanSeconds, 70)
  assert.deepEqual(report.jobs.map(job => [job.name, job.seconds]), [['build', 20], ['browser (1)', 39], ['browser (2)', 49]])
  assert.equal(report.jobs[0].steps[0].seconds, 20)
  assert.equal(completedCiTimings({ jobs: [] }).observedSpanSeconds, null)
  assert.throws(() => completedCiTimings({}), /Invalid CI jobs/)
})

test('comparisons handle zero and preserve the direction of changes', () => {
  assert.deepEqual(relativeChange(100, 80), { before: 100, after: 80, delta: -20, percent: -20 })
  assert.equal(relativeChange(0, 3).percent, null)
  assert.throws(() => relativeChange(1, -1), /Invalid metric comparison/)
})
