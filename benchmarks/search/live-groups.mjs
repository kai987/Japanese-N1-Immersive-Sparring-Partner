import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { liveUnits } from '../../src/data/live-reaction-units.ts'
import { liveGroupSearchFields, matchesLiveGroup } from '../../src/lib/liveReactions.ts'
import { getSearchTerms, normalizeSearchText } from '../../src/lib/searchHighlight.ts'
import { getVisibleLiveSource } from '../../src/lib/liveSourcePresentation.ts'

// Previous eager projection, retained only as a benchmark comparator.
function eagerProjection() {
  const cache = new WeakMap()
  const prepare = group => {
    let value = cache.get(group)
    if (!value) {
      const source = getVisibleLiveSource(group)
      const fields = [group.title, group.subtitle, ...group.points,
        ...group.entries.flatMap(item => [item.expression, item.reading, item.meaning, item.note ?? '']),
        ...group.examples.flatMap(item => [item.japanese, item.chinese]),
        ...(source ? [source.quote, source.translation] : [])]
      value = { fields, normalized: fields.map(normalizeSearchText) }
      cache.set(group, value)
    }
    return value
  }
  return {
    fields: group => prepare(group).fields,
    matches: (group, query) => {
      const fields = prepare(group).normalized
      return getSearchTerms(query).every(word => fields.some(text => text.includes(word)))
    },
  }
}

const groups = liveUnits.flatMap(unit => unit.groups)
const queries = ['', ' \t', '～ 〜 ~', 'ない', 'ＡＰＩ', 'ｶﾞｯﾂ', '果断', '予感', 'おもいきりなぐる', '先生 ライブ', '不存在的查询']
const reference = eagerProjection()
for (const group of groups) {
  assert.deepEqual(liveGroupSearchFields(group), reference.fields(group))
  for (const query of queries) assert.equal(matchesLiveGroup(group, query), reference.matches(group, query), `${group.id}: ${query}`)
}

const candidate = { fields: liveGroupSearchFields, matches: matchesLiveGroup }
const operations = {
  emptyQuery: (api, group) => Number(api.matches(group, '')),
  originalFields: (api, group) => api.fields(group).length,
}
const samples = 7
const report = {}
for (const [corpus, source] of [['latest', liveUnits[0].groups], ['all', groups]]) {
  report[corpus] = { groups: source.length }
  for (const [name, operation] of Object.entries(operations)) {
    const timings = { eager: [], lazy: [] }
    let checksum
    for (let sample = 0; sample < samples; sample++) {
      for (const mode of sample % 2 ? ['lazy', 'eager'] : ['eager', 'lazy']) {
        // Cloning occurs outside the timed region; each identity is cold.
        const cold = structuredClone(source)
        const api = mode === 'eager' ? eagerProjection() : candidate
        const start = performance.now()
        let result = 0
        for (const group of cold) result += operation(api, group)
        timings[mode].push(performance.now() - start)
        if (checksum === undefined) checksum = result
        assert.equal(result, checksum)
      }
    }
    report[corpus][name] = { samplesMs: timings,
      medianMs: Object.fromEntries(Object.entries(timings).map(([mode, values]) => [mode, [...values].sort((a, b) => a - b)[3]])), checksum }
  }
}
console.log(JSON.stringify({ node: process.version, latestUnit: liveUnits[0].id,
  corpusSha256: createHash('sha256').update(JSON.stringify(liveUnits)).digest('hex'),
  parity: { groups: groups.length, queries: queries.length }, report,
  scope: 'Cold group projection only, with alternating order and original field/search parity; not full build or browser latency.' }, null, 2))
