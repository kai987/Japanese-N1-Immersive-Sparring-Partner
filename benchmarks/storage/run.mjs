import assert from 'node:assert/strict'
import { CompactMixedJournal } from '../../src/lib/compactMixedJournal.ts'
import { validateLearningRecords, learningRecordKeys } from '../../src/lib/progressBackup.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { SharedStorage, exactReplayBudget } from '../../src/lib/sharedStorage.ts'
import { decodeProgress, initialProgress } from '../../src/lib/progress.ts'
import { applyOrderedStorageMutations, applyStorageMutations, stableValue, stableAttemptValue } from '../../src/lib/storageMerge.ts'
import { journalValidationBudget } from '../../src/lib/journalValidationCache.ts'
import { historySizes, ultraHistorySizes, learningHistory } from './fixture.ts'

const key = 'n1-progress', prefix = 'n1-record-journal-v1:n1-progress:'
class IndexedStorage {
  constructor(entries) { this.values = new Map(entries); this.keys = [...this.values.keys()]; this.reads = 0; this.enumerations = 0 }
  get length() { return this.keys.length }
  key(i) { this.enumerations++; return this.keys[i] ?? null }
  getItem(key) { this.reads++; return this.values.get(key) ?? null }
  setItem(key, value) { if (!this.values.has(key)) this.keys.push(key); this.values.set(key, value) }
}
function run(fixture, memoize) {
  const storage = new IndexedStorage(fixture.entries)
  storage.setItem(key, JSON.stringify(initialProgress))
  let decodes = 0
  const decode = value => { decodes++; return decodeProgress(value) }
  const sample = task => {
    const reads = storage.reads, enumerations = storage.enumerations, before = decodes
    const start = performance.now(), value = task()
    return { value, stats: { ms: performance.now() - start, reads: storage.reads - reads,
      keyEnumerations: storage.enumerations - enumerations, decodes: decodes - before } }
  }
  const cold = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  const a = cold.value
  assert.deepEqual(a.getSnapshot().value, fixture.expected)
  a.retry(); a.refresh()
  const b = new SharedStorage(key, initialProgress, decode, () => storage, memoize)
  b.refresh()
  const unchanged = sample(() => a.refresh())
  const save = sample(() => a.update(previous => ({ ...previous, vocab: { ...previous.vocab, 'benchmark-new': 'mastered' } })))
  const sync = sample(() => b.refresh())
  const expected = { ...fixture.expected, vocab: { ...fixture.expected.vocab, 'benchmark-new': 'mastered' } }
  assert.deepEqual(a.getSnapshot().value, expected); assert.deepEqual(b.getSnapshot().value, expected)
  const restored = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  assert.deepEqual(restored.value.getSnapshot().value, expected)
  storage.setItem(key, JSON.stringify(initialProgress))
  const recovery = sample(() => new SharedStorage(key, initialProgress, decode, () => storage, memoize))
  assert.deepEqual(recovery.value.getSnapshot().value, expected)
  assert.equal([...storage.values.keys()].filter(name => name.startsWith(prefix)).length, fixture.count + 1)
  return { cold: cold.stats, unchanged: unchanged.stats, save: save.stats, sync: sync.stats, restored: restored.stats, recovery: recovery.stats }
}
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)]
const results = []
const orderedReplay = []
for (const count of historySizes) {
  const fixture = learningHistory(count), samples = { reference: [], memo: [] }
  run(fixture, false); run(fixture, true)
  for (let round = 0; round < 5; round++) for (const mode of round % 2 ? ['memo','reference'] : ['reference','memo'])
    samples[mode].push(run(fixture, mode === 'memo'))
  const medians = Object.fromEntries(Object.entries(samples).map(([mode, rows]) => [mode,
    Object.fromEntries(Object.keys(rows[0]).map(phase => [phase, Object.fromEntries(Object.keys(rows[0][phase]).map(metric =>
      [metric, median(rows.map(row => row[phase][metric]))]))]))]))
  assert.equal(medians.reference.unchanged.reads, medians.memo.unchanged.reads)
  assert.equal(medians.reference.unchanged.keyEnumerations, medians.memo.unchanged.keyEnumerations)
  const result = { count, attempts: fixture.attemptCount, journalTextUnits: fixture.journalTextUnits, samples, medians }
  results.push(result)
  // The durable reader already sorted/deduplicated this fixture. Compare
  // only the redundant canonicalization cost, with identical replay work.
  const rows = fixture.entries.map(([, raw]) => JSON.parse(raw))
  const measureOrdered = mode => {
    const start = performance.now()
    const value = (mode === 'canonical' ? applyStorageMutations : applyOrderedStorageMutations)(initialProgress, rows)
    const elapsed = performance.now() - start
    assert.deepEqual(value, fixture.expected)
    return elapsed
  }
  const orderSamples = { canonical: [], ordered: [] }
  measureOrdered('canonical'); measureOrdered('ordered')
  for (let round = 0; round < 7; round++) for (const mode of round % 2 ? ['ordered','canonical'] : ['canonical','ordered']) orderSamples[mode].push(measureOrdered(mode))
  const orderedResult = { count, samples: orderSamples, medianMs: { canonical: median(orderSamples.canonical), ordered: median(orderSamples.ordered) } }
  orderedReplay.push(orderedResult)
  console.log('N1 ordered replay comparison: ' + JSON.stringify(orderedResult))
  console.log('N1 long history medians: ' + JSON.stringify({ count, attempts: fixture.attemptCount, journalTextUnits: fixture.journalTextUnits, medians }))
}
// Above the exact-replay and validation cache budgets, test full recovery
// rather than expanding the caches. The adapter intentionally has no quota.
const ultra = []
for (const count of ultraHistorySizes) {
  const fixture = learningHistory(count)
  const samples = []
  for (let round = 0; round < 3; round++) samples.push(run(fixture, true))
  const medians = Object.fromEntries(Object.keys(samples[0]).map(phase => [phase,
    Object.fromEntries(Object.keys(samples[0][phase]).map(metric=>[metric,median(samples.map(row=>row[phase][metric]))]))]))
  const item = { count, attempts: fixture.attemptCount, journalTextUnits: fixture.journalTextUnits, samples, medians }
  ultra.push(item)
  console.log('N1 ultra history medians: '+JSON.stringify({ count, attempts:item.attempts, journalTextUnits:item.journalTextUnits, medians }))
}
// Compare the exact same canonical keys, including equal timestamps,
// reversed property insertion order and a small legacy-metadata fraction.
const attemptSignatures=[]
for(const count of [10000,100000]){
  const attempts=Array.from({length:count},(_,i)=>{
    const at=i%9===0?null:new Date(Date.UTC(2026,11,8)+(i%1000)*1000).toISOString(),answer=i%4
    return i%31===0?{answer,at,legacy:{b:1,a:2}}:i%2?{at,answer}:{answer,at}
  })
  const reference=attempts.map(stableValue)
  const samples={generic:[],specialized:[]}
  const run=(mode)=>{
    const t=performance.now(),keys=attempts.map(mode==='generic'?stableValue:stableAttemptValue),elapsed=performance.now()-t
    assert.deepEqual(keys,reference)
    return elapsed
  }
  run('generic');run('specialized')
  for(let i=0;i<5;i++)for(const mode of i%2?['specialized','generic']:['generic','specialized'])samples[mode].push(run(mode))
  const item={count,samples,medianMs:{generic:median(samples.generic),specialized:median(samples.specialized)}}
  attemptSignatures.push(item)
  console.log('N1 canonical attempt signature comparison: '+JSON.stringify(item))
}
// Paired complete replay on identical expanded legacy journal entries.
const numericReplay=[]
for(const count of [32,128,512,1000]){
  for(const repeated of [false,true]){
    const history=[],rows=[]
    for(let i=0;i<count;i++){
      const attempt={answer:i%4,at:repeated?null:new Date(Date.UTC(2026,11,8)+i*1000).toISOString()}
      rows.push({version:1,id:'numeric-'+i,clock:i+1,changes:[
        {kind:'set',path:['readingAnswers','q'],value:attempt.answer},
        {kind:'attempts',path:['readingAttempts','q'],before:history.slice(),add:[attempt]},
        ...(i%16===0?[{kind:'set',path:['vocab','word-'+i],value:'mastered'}]:[]),
      ]})
      history.push(attempt)
    }
    const reference=applyOrderedStorageMutations(initialProgress,rows,'reference')
    const samples={reference:[],numeric:[]}
    const run=mode=>{
      const t=performance.now(),value=applyOrderedStorageMutations(initialProgress,rows,mode),elapsed=performance.now()-t
      assert.deepEqual(value,reference)
      return elapsed
    }
    run('reference');run('numeric')
    for(let i=0;i<5;i++)for(const mode of i%2?['numeric','reference']:['reference','numeric'])samples[mode].push(run(mode))
    const item={count,repeated,storedAttemptEntries:count*(count+1)/2,samples,
      medianMs:{reference:median(samples.reference),numeric:median(samples.numeric)}}
    numericReplay.push(item)
    console.log('N1 numeric mixed replay: '+JSON.stringify(item))
  }
}
// Actual expanded mixed legacy operations versus compact semantic replay.
// Time packing/validation separately from cold projection and incremental
// unrelated-store update. Raw source evidence is not included in compact bytes.
const compactMixed=[]
for(const count of [128,512,1000]){
  const base={'n1-progress':structuredClone(initialProgress),'n1-completed-lessons':{},'n1-theme':'light',
    'n1-live-reactions-progress-v1':{version:1,groups:{}}}
  const operations=[],history=[]
  for(let i=0;i<count;i++){
    const attempt={answer:i%4,at:new Date(Date.UTC(2026,11,9)+i*1000).toISOString()}
    operations.push({store:'n1-progress',mutation:{version:1,id:'mixed-'+i,clock:i+1,changes:[
      {kind:'set',path:['readingAnswers','q'],value:attempt.answer},
      {kind:'attempts',path:['readingAttempts','q'],before:history.slice(),add:[attempt]},
      ...(i%16===0?[{kind:'set',path:['vocab','word-'+i],value:'mastered'}]:[]),
    ]}})
    history.push(attempt)
  }
  const reference=()=>validateLearningRecords(Object.fromEntries(learningRecordKeys.map(key=>[key,
    applyStorageMutations(base[key],operations.filter(r=>r.store===key).map(r=>r.mutation))])))
  const initial=new CompactMixedJournal(base,'bench')
  let start=performance.now(),delta=initial.prepare(operations),packMs=performance.now()-start
  const samples={reference:[],compact:[],accept:[]}
  const expected=reference()
  for(let i=0;i<5;i++)for(const mode of i%2?['compact','reference']:['reference','compact']){
    if(mode==='reference'){
      start=performance.now();const result=reference();samples.reference.push(performance.now()-start)
      assert.deepEqual(result,expected)
    }else{
      const reader=new CompactMixedJournal(base,'bench')
      start=performance.now();reader.accept(delta);samples.accept.push(performance.now()-start)
      start=performance.now();const result=reader.replay();samples.compact.push(performance.now()-start)
      assert.deepEqual(result.records,expected)
    }
  }
  initial.accept(delta);initial.replay()
  const prior=initial.replay().records
  const addition=initial.prepare([{store:'n1-theme',mutation:{version:1,id:'theme',clock:count+1,
    changes:[{kind:'set',path:[],value:'dark'}]}}])
  start=performance.now();initial.accept(addition);const next=initial.replay(),incrementalMs=performance.now()-start
  assert.equal(next.questions,0);assert.equal(next.records['n1-theme'],'dark')
  assert.equal(next.records['n1-progress'].readingAttempts.q,prior['n1-progress'].readingAttempts.q)
  const result={count,nodes:delta.nodeCount,expandedBytes:Buffer.byteLength(JSON.stringify(operations)),
    compactBytes:Buffer.byteLength(JSON.stringify(delta)),packMs,incrementalMs,samples,
    medianMs:Object.fromEntries(Object.entries(samples).map(([mode,v])=>[mode,median(v)]))}
  compactMixed.push(result)
  console.log('N1 compact mixed journal comparison: '+JSON.stringify(result))
}
const report = { schema: 1, node: process.version, exactReplayBudget, journalValidationBudget, results, orderedReplay, ultra, attemptSignatures, numericReplay, compactMixed,
  scope: 'Paired Node measurements, same implementation with exact-replay reuse disabled/enabled, constant-time in-memory storage. Not real browser disk/event latency.' }
if (process.env.N1_STORAGE_REPORT) {
  mkdirSync(dirname(process.env.N1_STORAGE_REPORT), { recursive: true })
  writeFileSync(process.env.N1_STORAGE_REPORT, JSON.stringify(report, null, 2) + '\n')
}
