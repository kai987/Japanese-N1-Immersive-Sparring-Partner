import test from 'node:test'
import assert from 'node:assert/strict'
import {CompactMixedJournal,type MixedOperation} from '../src/lib/compactMixedJournal.ts'
import {eventStorageChanges} from '../src/lib/eventLearningChanges.ts'
import {applyStorageMutations,type StorageMutation} from '../src/lib/storageMerge.ts'
import {validateLearningRecords,learningRecordKeys,type LearningRecords} from '../src/lib/progressBackup.ts'
import {initialProgress} from '../src/lib/progress.ts'
import type {ReadingAttempt} from '../src/types.ts'

function base():LearningRecords{
  return {'n1-progress':{...structuredClone(initialProgress),readingAnswers:{q:1},
    readingAttempts:{q:[{answer:1,at:null},{answer:1,at:null}]}},
    'n1-completed-lessons':{},'n1-theme':'light','n1-live-reactions-progress-v1':{version:1,groups:{}}}
}
function reference(initial:LearningRecords,operations:MixedOperation[]){
  const ordered=[...operations].sort((a,b)=>a.mutation.clock-b.mutation.clock||a.mutation.id.localeCompare(b.mutation.id))
  const result=Object.fromEntries(learningRecordKeys.map(key=>[key,applyStorageMutations(initial[key],
    ordered.filter(op=>op.store===key).map(op=>({...op.mutation,changes:op.mutation.changes.filter(c=>c.kind!=='attempts')})))])) as unknown as LearningRecords
  for(const op of ordered)if(op.store==='n1-progress')for(const c of op.mutation.changes)if(c.kind==='attempts'){
    const question=c.path[1],history=result['n1-progress'].readingAttempts[question]??[]
    result['n1-progress'].readingAttempts[question]=[...history,...c.add as ReadingAttempt[]]
  }
  for(const history of Object.values(result['n1-progress'].readingAttempts))history.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
  return validateLearningRecords(result)
}
const op=(store:MixedOperation['store'],id:string,clock:number,changes:StorageMutation['changes']):MixedOperation=>
  ({store,mutation:{version:1,id,clock,changes}})

test('production event diff retains each new occurrence without serializing old histories',()=>{
  const initial=base()['n1-progress']
  const observed=Object.freeze([...Array.from({length:10000},()=>({answer:1,at:null} as ReadingAttempt))]) as unknown as ReadingAttempt[]
  const before={...initial,readingAttempts:{q:observed},readingAnswers:{q:1}}
  const a={answer:1,at:null}
  const after={...before,readingAttempts:{q:[...observed,a]},studyDates:['2026-12-09']}
  const changes=eventStorageChanges('n1-progress',before,after)
  assert.deepEqual(changes,[{kind:'attempts',path:['readingAttempts','q'],before:[],add:[a]},
    {kind:'members',path:['studyDates'],add:['2026-12-09'],remove:[]}])
  assert.ok(JSON.stringify(changes).length<250)
  assert.throws(()=>eventStorageChanges('n1-progress',before,{...before,readingAttempts:{q:[]}}),/cannot be removed/)
  const reordered=structuredClone(after)
  assert.deepEqual(eventStorageChanges('n1-progress',after,reordered),[])
})
test('event reducer and warm history reuse agree with independent full replay across mixed and late changes',()=>{
  let seed=781
  const random=(n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
  for(let trial=0;trial<20;trial++){
    const initial=base(),journal=new CompactMixedJournal(initial,'trial-'+trial,'event-v2'),rows:MixedOperation[]=[]
    let previous=journal.replay().records
    for(let i=0;i<120;i++){
      const clock=i%13===0?random(i+1):i+1,id='r-'+i,q='q'+random(4)
      const item:ReadingAttempt={answer:random(4),at:i%7===0?null:new Date(Date.UTC(2026,11,9)+random(8)*1000).toISOString()}
      const selection=random(7)
      const current=selection===0?op('n1-theme',id,clock,[{kind:'set',path:[],value:i%2?'dark':'light'}]):
        selection===1?op('n1-completed-lessons',id,clock,[{kind:'set',path:['2026-12-09'],value:i%2===0}]):
        selection===2?op('n1-live-reactions-progress-v1',id,clock,[{kind:'set',path:['groups','g'+random(5)],value:'review'}]):
        selection===3?op('n1-progress',id,clock,[{kind:'members',path:['studyDates'],add:['2026-12-09'],remove:['2026-12-08']}]):
        selection===4?op('n1-progress',id,clock,[{kind:'remove',path:['vocab','v'+random(5)]}]):
        op('n1-progress',id,clock,[{kind:'set',path:['readingAnswers',q],value:item.answer},
          {kind:'attempts',path:['readingAttempts',q],before:[],add:[item,...(i%5===0?[item]:[])]}])
      journal.accept(journal.prepare([current]));rows.push(current)
      const next=journal.replay()
      assert.deepEqual(next.records,reference(initial,rows))
      assert.deepEqual(journal.replayReference().records,next.records)
      assert.equal(journal.replayReference().mode,'unchanged')
      if(!next.questions)assert.equal(next.records['n1-progress'].readingAttempts,previous['n1-progress'].readingAttempts)
      assert.equal(journal.replay().records,next.records)
      previous=next.records
    }
    const cold=new CompactMixedJournal(initial,'trial-'+trial,'event-v2')
    cold.accept(journal.snapshot())
    assert.deepEqual(cold.replay().records,previous)
  }
})
test('event warm append retains immutable prior attempt references and canonical tie order',()=>{
  const journal=new CompactMixedJournal(base(),'warm','event-v2')
  const a={answer:2,at:'2026-12-09T00:00:00Z'},b={answer:3,at:a.at}
  journal.accept(journal.prepare([op('n1-progress','a',1,[{kind:'attempts',path:['readingAttempts','q'],before:[],add:[a]}])]))
  const prior=journal.replay().records['n1-progress'].readingAttempts.q
  journal.accept(journal.prepare([op('n1-progress','b',2,[{kind:'attempts',path:['readingAttempts','q'],before:[],add:[b]}])]))
  const next=journal.replay().records['n1-progress'].readingAttempts.q
  assert.equal(next[2],prior[2]);assert.deepEqual(next.slice(-2),[a,b])
  assert.ok(Object.isFrozen(next)&&Object.isFrozen(next[2]))
  journal.accept(journal.prepare([op('n1-progress','late',0,[{kind:'attempts',path:['readingAttempts','q'],before:[],add:[b]}])]))
  assert.deepEqual(journal.replay().records['n1-progress'].readingAttempts.q.slice(-3),[b,a,b])
})
