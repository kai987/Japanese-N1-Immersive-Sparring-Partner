import test from 'node:test'
import assert from 'node:assert/strict'
import {anchorLegacySource,planLegacyReconciliation,assertNewEventOperations,assertLegacyHistoryCovered} from '../src/lib/legacyReconciliation.ts'
import {CompactMixedJournal,type MixedOperation} from '../src/lib/compactMixedJournal.ts'
import {initialProgress} from '../src/lib/progress.ts'
import {learningRecordKeys,type LearningRecords} from '../src/lib/progressBackup.ts'
import {storageJournalPrefix,type StorageMutation} from '../src/lib/storageMerge.ts'
import {validateLearningSource,type LearningSource} from '../benchmarks/storage/learning-cutover-admission.ts'

const attempt={answer:1,at:null}
function operation(id:string,clock:number):MixedOperation{
  return {store:'n1-progress',mutation:{version:1,id,clock,changes:[
    {kind:'set',path:['readingAnswers','q'],value:1},
    {kind:'attempts',path:['readingAttempts','q'],before:[],add:[attempt]},
  ]}}
}
function fixture():LearningSource{
  const records:LearningRecords={'n1-progress':{...structuredClone(initialProgress),readingAnswers:{q:1},readingAttempts:{q:[attempt,attempt]}},
    'n1-completed-lessons':{},'n1-theme':'light','n1-live-reactions-progress-v1':{version:1,groups:{}}}
  const source:LearningSource={version:1,stores:learningRecordKeys.map(key=>({key,projection:JSON.stringify(records[key]),rows:[]}))}
  add(source,operation('anchor',10))
  return source
}
function add(source:LearningSource,op:MixedOperation){
  const store=source.stores.find(s=>s.key===op.store)!
  store.rows.push({name:storageJournalPrefix(op.store)+op.mutation.id,raw:JSON.stringify(op.mutation)})
  store.rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
}
test('anchored event journal never absorbs distinct additions or replays historic operation IDs',()=>{
  const source=fixture(),{base,frontier}=anchorLegacySource(source)
  const count=base['n1-progress'].readingAttempts.q.length
  assert.equal(count,2)
  const journal=new CompactMixedJournal(base,'event-test','event-v2')
  const current=structuredClone(source)
  add(current,operation('old-tab',12))
  const plan=planLegacyReconciliation(frontier,current)
  const local=operation('new-tab',13)
  assertNewEventOperations(frontier,[local])
  journal.accept(journal.prepare([local]))
  journal.accept(journal.prepare(plan.operations))
  assert.equal(journal.replay().records['n1-progress'].readingAttempts.q.length,count+2)
  assert.equal(journal.prepare(plan.operations).rows.length,0)
  assert.equal(planLegacyReconciliation(plan.frontier,current).operations.length,0)
  assert.throws(()=>assertNewEventOperations(frontier,[operation('anchor',20)]),/already included/)
  assert.throws(()=>assertNewEventOperations(frontier,[operation('regressed',9)]),/clock precedes/)
  const cold=new CompactMixedJournal(base,'event-test','event-v2')
  cold.accept(journal.snapshot())
  assert.deepEqual(cold.replay().records,journal.replay().records)
})
test('legacy reconciliation accepts only verified append-only rows and projections',()=>{
  const source=fixture(),{frontier}=anchorLegacySource(source)
  const current=structuredClone(source)
  add(current,operation('old-tab',11))
  const next=planLegacyReconciliation(frontier,current)
  const projected=structuredClone(current)
  projected.stores[0].projection=JSON.stringify(validateLearningSource(current).records['n1-progress'])
  const advance=planLegacyReconciliation(next.frontier,projected)
  assert.equal(advance.changed,JSON.stringify(projected)!==JSON.stringify(current))
  assert.equal(advance.operations.length,0)
  const missing=structuredClone(current);missing.stores[0].rows.shift()
  assert.throws(()=>planLegacyReconciliation(next.frontier,missing),/deletion/)
  const rewritten=structuredClone(current)
  const changed:StorageMutation=JSON.parse(rewritten.stores[0].rows[0].raw)
  rewritten.stores[0].rows[0].raw=JSON.stringify({...changed,clock:changed.clock+1})
  assert.throws(()=>planLegacyReconciliation(next.frontier,rewritten),/rewrite/)
  const divergent=structuredClone(current)
  divergent.stores[2].projection=JSON.stringify('dark')
  assert.throws(()=>planLegacyReconciliation(next.frontier,divergent),/projection diverged/)
  const late=structuredClone(source);add(late,operation('late',1))
  assert.throws(()=>planLegacyReconciliation(frontier,late),/clock precedes/)
})

test('post-anchor reconciliation rejects uncovered before-list evidence and implicit answer histories',()=>{
  const source=fixture(),{base,frontier}=anchorLegacySource(source)
  const foreign={answer:3,at:'2026-12-09T00:00:00Z'}
  const advanced=structuredClone(source)
  // A projection-only legacy answer could synthesize a fallback history;
  // the new engine must not acknowledge a disappearing synthetic event.
  const implicit:MixedOperation={store:'n1-progress',mutation:{version:1,id:'implicit',clock:11,
    changes:[{kind:'set',path:['readingAnswers','new-q'],value:1}]}}
  const event=new CompactMixedJournal(base,'event-implicit','event-v2')
  event.accept(event.prepare([implicit]))
  assert.throws(()=>event.replay(),/explicit answer history/)
  const op:MixedOperation={store:'n1-progress',mutation:{version:1,id:'before-evidence',clock:12,
    changes:[{kind:'attempts',path:['readingAttempts','foreign-q'],before:[foreign],add:[attempt]}]}}
  add(advanced,op)
  const plan=planLegacyReconciliation(frontier,advanced)
  const journal=new CompactMixedJournal(base,'event-coverage','event-v2')
  journal.accept(journal.prepare(plan.operations))
  assert.throws(()=>assertLegacyHistoryCovered(journal.replay().records,advanced),/uncovered evidence/)
})
