import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { relativeChange } from './report.ts'

const [beforePath, afterPath] = process.argv.slice(2)
if (!beforePath || !afterPath) throw new Error('Usage: npm run bench:site:compare -- baseline.json candidate.json')
const load = path => JSON.parse(readFileSync(path, 'utf8'))
const before = load(beforePath), after = load(afterPath)
assert.equal(before.schema, 1); assert.equal(after.schema, 1)
const comparableSettings = ({ rounds: _rounds, ...rest }) => rest
assert.deepEqual(comparableSettings(before.settings), comparableSettings(after.settings), 'Different benchmark workload')
const matchingEnvironment = JSON.stringify(before.environment) === JSON.stringify(after.environment)
const sameCorpus = before.source.latestDate === after.source.latestDate && before.source.studySnapshotCommit === after.source.studySnapshotCommit &&
  before.source.lessonCount === after.source.lessonCount && before.source.searchIndex?.sha256 === after.source.searchIndex?.sha256 &&
  before.source.noteSearchIndex?.sha256 === after.source.noteSearchIndex?.sha256
const metrics = {}
for (const [profile, baseline] of Object.entries(before.summaries)) {
  metrics[profile] = {}
  for (const [name, value] of Object.entries(baseline)) {
    const candidate = after.summaries[profile]?.[name]
    if (!candidate) throw Error('Missing metric ' + profile + '/' + name)
    metrics[profile][name] = { median: relativeChange(value.median, candidate.median), p95: relativeChange(value.p95, candidate.p95) }
  }
}
console.log(JSON.stringify({ matchingEnvironment, sameCorpus, baselineRounds: before.settings.rounds, candidateRounds: after.settings.rounds,
  warning: matchingEnvironment && sameCorpus ? 'Controlled workload comparison; hosted timing variation still exists.' : 'Environment or corpus differs: do not attribute timing changes solely to code.',
  metrics }, null, 2))
