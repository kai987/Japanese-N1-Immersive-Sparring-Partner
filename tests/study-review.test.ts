import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateStudySnapshot, withItStudy, type StudySnapshot, type VocabularySourceCard } from '../src/lib/itStudy.ts'
import type { DailyLesson } from '../src/types.ts'
const load=()=>JSON.parse(readFileSync(new URL('../src/data/it-study-snapshot.json',import.meta.url),'utf8')) as StudySnapshot
const raw=()=>JSON.parse(readFileSync(new URL('../src/data/daily/2026-09-18.json',import.meta.url),'utf8')).lesson as DailyLesson
test('source snapshot uses the complete report denominator and distinguishes issue #38 from N1 Day20',()=>{
 const snapshot=validateStudySnapshot(load()), lesson=withItStudy(raw(),snapshot)
 assert.equal(lesson.issueNumber,38); assert.equal(lesson.day,20)
 assert.equal(lesson.vocabulary.length,20)
 assert.deepEqual(lesson.grammar.map(card=>card.pattern),snapshot.grammarLessons!['2026-09-18'].grammar.map(card=>card.pattern))
 assert.equal(lesson.vocabulary.filter(c=>c.studyKind==='review').length,3)
 assert.equal(lesson.grammar.filter(c=>c.studyKind==='new').length,0)
 assert.ok(lesson.grammar.every(c=>c.reportFrequency?.totalDays===snapshot.totalDays))
})
test('independent reading, immersion and same-card progress keys stay unchanged',()=>{
 const original=raw(), lesson=withItStudy(original,load())
 assert.deepEqual(lesson.immersion,original.immersion); assert.deepEqual(lesson.reading,original.reading)
 assert.equal(lesson.title,original.title)
 for(const card of original.vocabulary){const kept=lesson.vocabulary.find(x=>x.word===card.word && x.example===card.example); if(kept)assert.equal(kept.id,card.id)}
 assert.equal(new Set(lesson.vocabulary.map(x=>x.id)).size,20)
 assert.deepEqual(withItStudy(lesson,load()).grammar.map(x=>x.id),lesson.grammar.map(x=>x.id))
})
test('tampered frequencies, duplicate cards, and falsely new reviews fail validation',()=>{
 let data=load(); data.lessons['2026-09-18'].vocabulary[0].reportFrequency.totalDays=20; assert.throws(()=>validateStudySnapshot(data),/frequency/)
 data=load(); data.lessons['2026-09-18'].grammar.push(data.lessons['2026-09-18'].grammar[0]);assert.throws(()=>validateStudySnapshot(data),/duplicate/)
 data=load(); data.lessons['2026-09-18'].grammar[0].studyKind='new';assert.throws(()=>validateStudySnapshot(data),/repeated NEW/)
})
test('reference levels are preserved instead of promoting N3 to N1',()=>{
 const snapshot=load(), lesson=withItStudy(raw(),snapshot)
 assert.deepEqual(lesson.grammar.map(x=>x.level),snapshot.lessons['2026-09-18'].grammar.map(x=>x.level))
})
test('IT/AI reference levels are preserved while unknown levels remain invalid',()=>{
 const snapshot=load()
 snapshot.lessons['2026-09-18'].vocabulary[0].level='IT/AI'
 assert.doesNotThrow(()=>validateStudySnapshot(snapshot))
 const lesson=withItStudy(raw(),snapshot)
 assert.equal(lesson.vocabulary[0].jlpt,'IT/AI')
 const invalid=load()
 invalid.lessons['2026-09-18'].vocabulary[0].level='UNKNOWN'
 assert.throws(()=>validateStudySnapshot(invalid),/invalid\/duplicate study card/)
})

test('five, six and seven grammar cards are valid without padding to eight',()=>{
 const date = '2026-10-31'
 for(const count of [5,6,7]){
  const data=load()
  assert.ok(data.lessons[date].grammar.length >= count)
  data.lessons[date].grammar=data.lessons[date].grammar.slice(0,count)
  data.grammarLessons![date].grammar=data.lessons[date].grammar
  assert.doesNotThrow(()=>validateStudySnapshot(data))
 }
 const short=load();short.lessons[date].grammar=short.lessons[date].grammar.slice(0,3)
 short.grammarLessons![date].grammar=short.lessons[date].grammar
 assert.throws(()=>validateStudySnapshot(short),/shortfall/)
})
test('legacy grammar-only snapshots preserve vocabulary, source text, questions and stable IDs',()=>{
 const date='2026-09-09'
 const original=JSON.parse(readFileSync(new URL(`../src/data/daily/${date}.json`,import.meta.url),'utf8')).lesson as DailyLesson
 const previous=load()
 delete previous.historicalVocabularyLessons
 const snapshot=validateStudySnapshot(previous),lesson=withItStudy(original,snapshot)
 assert.equal(lesson.grammar.length,snapshot.grammarLessons![date].grammar.length)
 assert.ok(lesson.grammar.some(card=>card.studyKind==='review'))
 assert.deepEqual(lesson.vocabulary.map(({reportFrequency,...card})=>card),original.vocabulary.map(({reportFrequency,...card})=>card))
 assert.deepEqual(lesson.immersion,original.immersion);assert.deepEqual(lesson.reading,original.reading)
 for(const card of original.grammar){const kept=lesson.grammar.find(x=>x.pattern===card.pattern && x.example===card.example);if(kept)assert.equal(kept.id,card.id)}
 assert.deepEqual(withItStudy(lesson,snapshot).grammar.map(card=>card.id),lesson.grammar.map(card=>card.id))
})

test('early vocabulary validates coverage and low-frequency order and preserves existing card IDs', () => {
 const date = '2026-09-09', before = '2026-09-08'
 const original = JSON.parse(readFileSync(new URL(`../src/data/daily/${date}.json`, import.meta.url), 'utf8')).lesson as DailyLesson
 const retained = original.vocabulary[0]
 const common: VocabularySourceCard = {
  term: retained.word, identity: retained.word, reading: retained.reading, exampleJa: retained.example, meaning: retained.meaning,
  firstIntroducedDate: date, studyKind: 'new', level: 'N1', priorAppearanceDays: 1,
  reportFrequency: { appearedDays: 2, totalDays: 2, percent: 100, appearedDates: [before, date] },
 }
 const rare: VocabularySourceCard = {
  ...common, term: '照らし合わせる', identity: '照らし合わせる', reading: 'てらしあわせる',
  exampleJa: '二つの資料を照らし合わせる。', meaning: '对照', level: 'N2', priorAppearanceDays: 0,
  reportFrequency: { appearedDays: 1, totalDays: 2, percent: 50, appearedDates: [date] },
 }
 const snapshot: StudySnapshot = {
  schemaVersion: 1, sourceCommit: '1'.repeat(40), frequencyScope: '日報',
  firstDate: before, lastDate: date, totalDays: 2, issueNumbers: { [before]: 1, [date]: 2 },
  policy: { effectiveFrom: '2026-09-18', vocabularyTarget: 20, grammarTarget: 8 },
  firstVocabulary: { [common.identity]: date, [rare.identity]: date }, firstGrammar: {},
  vocabularyFrequency: { [common.identity]: common.reportFrequency, [rare.identity]: rare.reportFrequency },
  grammarFrequency: {}, lessons: {},
  historicalVocabularyLessons: { [before]: { issueNumber: 1, vocabulary: [] }, [date]: { issueNumber: 2, vocabulary: [rare, common] } },
 }
 const lesson = withItStudy(original, validateStudySnapshot(snapshot))
 assert.deepEqual(lesson.vocabulary.map(card => card.word), [rare.term, common.term])
 assert.equal(lesson.vocabulary[1].id, retained.id)
 assert.deepEqual(lesson.immersion, original.immersion)
 assert.deepEqual(lesson.reading, original.reading)
 assert.equal(withItStudy({ ...original, date: before }, snapshot).vocabulary.length, original.vocabulary.length)

 const unordered = structuredClone(snapshot)
 unordered.historicalVocabularyLessons![date].vocabulary.reverse()
 assert.throws(() => validateStudySnapshot(unordered), /low-frequency order/)
 const incomplete = structuredClone(snapshot)
 delete incomplete.historicalVocabularyLessons![before]
 assert.throws(() => validateStudySnapshot(incomplete), /Incomplete historical vocabulary/)
 snapshot.historicalVocabularyLessons![date].vocabulary.pop()
 assert.throws(() => validateStudySnapshot(snapshot), /missing original historical vocabulary/)
})
test('historical snapshot rejects missing dates, false-new cards and absent evidence',()=>{
 let data=load();delete data.grammarLessons!['2026-09-09'];assert.throws(()=>validateStudySnapshot(data),/Incomplete/)
 data=load();data.grammarLessons!['2026-09-09'].grammar.find(card=>card.studyKind==='review')!.studyKind='new';assert.throws(()=>validateStudySnapshot(data),/repeated NEW/)
 data=load();delete data.grammarLessons!['2026-09-09'].grammar.find(card=>card.studyKind==='review')!.reviewEvidence;assert.throws(()=>validateStudySnapshot(data),/evidence/)
})

test('vocabulary boundaries require actual non-empty term and reading strings before conversion', () => {
 for (const field of ['term', 'reading'] as const) for (const invalid of [undefined, null, '', ' \t ', 12, ['語彙']]) {
  const data = load(), date = '2026-09-18', card = data.lessons[date].vocabulary[0]
  const identity = card.identity
  if (invalid === undefined) Reflect.deleteProperty(card, field)
  else Object.assign(card, { [field]: invalid })
  assert.throws(() => validateStudySnapshot(data), error => error instanceof Error &&
    error.message.includes(date) && error.message.includes(identity) && error.message.includes(`.${field}`))
 }
})

test('full and historical grammar views enforce the same pattern and metadata field types', () => {
 for (const source of ['lessons', 'grammarLessons'] as const) for (const [field, invalid] of [
  ['pattern', undefined], ['pattern', ' '], ['pattern', 5], ['meaning', {}], ['exampleJa', []],
  ['note', 123], ['reviewEvidence', { form: 'ため', excerpt: 4, sourceKind: 'article' }],
 ] as const) {
  const data = load(), date = source === 'lessons' ? '2026-09-18' : '2026-09-09'
  const card = data[source]![date].grammar[0], identity = card.identity
  if (invalid === undefined) Reflect.deleteProperty(card, field)
  else Object.assign(card, { [field]: invalid })
  assert.throws(() => validateStudySnapshot(data), error => error instanceof Error &&
    error.message.includes(date) && error.message.includes(identity) && error.message.includes(`.${field}`))
 }
})

test('snapshot validation accepts unknown JSON and reports structural errors before property access', () => {
 for (const input of [null, [], 'snapshot', 3]) assert.throws(() => validateStudySnapshot(input), /snapshot: expected an object/)
 for (const [field, value] of [['issueNumbers', null], ['lessons', []], ['policy', undefined], ['firstVocabulary', false]] as const) {
  const data = load()
  Object.assign(data, { [field]: value })
  assert.throws(() => validateStudySnapshot(data), new RegExp(`snapshot\\.${field}: expected an object`))
 }
 const data = load()
 Object.assign(data.lessons['2026-09-18'].vocabulary[0].reportFrequency, { appearedDates: '2026-09-18' })
 assert.throws(() => validateStudySnapshot(data), /2026-09-18.*reportFrequency.*frequency fields/)
})
