import test from 'node:test'
import assert from 'node:assert/strict'
import {CompactMixedJournal,compactAdmittedSource,type MixedOperation,type CompactDelta} from '../src/lib/compactMixedJournal.ts'
import {initialProgress} from '../src/lib/progress.ts'
import {applyStorageMutations,type StorageChange,type StorageMutation} from '../src/lib/storageMerge.ts'
import {validateLearningRecords,type LearningRecords,learningRecordKeys} from '../src/lib/progressBackup.ts'
import type {ReadingAttempt} from '../src/types.ts'

const base=():LearningRecords=>({'n1-progress':structuredClone(initialProgress),'n1-completed-lessons':{},
  'n1-theme':'light','n1-live-reactions-progress-v1':{version:1,groups:{}}})
const op=(store:MixedOperation['store'],id:string,clock:number,changes:StorageChange[]):MixedOperation=>
  ({store,mutation:{version:1,id,clock,changes}})
const answer=(id:string,clock:number,q:string,before:ReadingAttempt[],add:ReadingAttempt[]):MixedOperation=>
  op('n1-progress',id,clock,[{kind:'set',path:['readingAnswers',q],value:add.at(-1)!.answer},
    {kind:'attempts',path:['readingAttempts',q],before,add}])
function reference(initial:LearningRecords,rows:MixedOperation[]){
  return validateLearningRecords(Object.fromEntries(learningRecordKeys.map(key=>[key,
    applyStorageMutations(initial[key],rows.filter(r=>r.store===key).map(r=>r.mutation))])))
}
test('compact mixed journal handles repeated metadata, branch histories, late clock, and every store with exact replay parity',()=>{
  const initial=base(),a={answer:1,at:null,legacy:{b:1,a:2}},b={at:null,answer:1,legacy:{a:2,b:1}},
    c={answer:3,at:null},d={answer:2,at:'2026-12-09T00:00:00Z'}
  initial['n1-progress'].readingAttempts.old=[a,a]
  const journal=new CompactMixedJournal(initial,'g'),all:MixedOperation[]=[]
  const commit=(rows:MixedOperation[])=>{
    const delta=journal.prepare(rows);journal.accept(delta);all.push(...rows)
    const actual=journal.replay().records,expected=reference(initial,all)
    assert.deepEqual(actual,expected)
    assert.equal(JSON.stringify(actual),JSON.stringify(expected))
  }
  commit([answer('a',10,'q',[a,b,c],[d]),answer('b',11,'q',[c,a,b],[d]),
    op('n1-theme','theme',12,[{kind:'set',path:[],value:'dark'}]),
    op('n1-completed-lessons','complete',12,[{kind:'set',path:['2026-12-09'],value:true}]),
    op('n1-live-reactions-progress-v1','live',13,[{kind:'set',path:['groups','old'],value:'review'}])])
  const previous=journal.replay()
  assert.equal(previous.mode,'unchanged')
  assert.equal(journal.replay().records,previous.records)
  const unrelated=op('n1-theme','theme-late',1,[{kind:'set',path:[],value:'light'}])
  journal.accept(journal.prepare([unrelated]));all.push(unrelated)
  const incremental=journal.replay()
  assert.equal(incremental.stores,1);assert.equal(incremental.questions,0)
  assert.equal(incremental.records['n1-progress'].readingAttempts.q,previous.records['n1-progress'].readingAttempts.q)
  assert.deepEqual(incremental.records,reference(initial,all))
  commit([answer('earlier',2,'q',[b,a],[c]),
    answer('another',14,'another',[],[a,a]),
    op('n1-progress','mixed',15,[{kind:'set',path:['vocab','word'],value:'mastered'},
      {kind:'members',path:['studyDates'],add:['2026-12-09'],remove:[]}])])
  assert.equal(journal.prepare([all[0]]).rows.length,0)
  assert.throws(()=>journal.prepare([answer('a',10,'q',[],[a])]),/Conflicting compact operation ID/)
  const cold=new CompactMixedJournal(initial,'g')
  cold.accept(journal.snapshot())
  assert.deepEqual(cold.replay().records,journal.replay().records)
  assert.deepEqual(cold.stats(),journal.stats())
})
test('seeded mixed parity over 2400 randomized operations including nonprefix branch order and clock rollback',()=>{
  let state=123
  const rnd=(n:number)=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n}
  for(let trial=0;trial<40;trial++){
    const initial=base(),journal=new CompactMixedJournal(initial,'trial-'+trial),rows:MixedOperation[]=[],views=new Map<string,ReadingAttempt[][]>()
    const pool:ReadingAttempt[]=[{answer:0,at:null},{answer:1,at:null},{answer:2,at:'2026-12-09T00:00:00Z'}]
    for(let i=0;i<60;i++){
      const q='q'+rnd(3),prior=views.get(q)??[[],[pool[0],pool[1],pool[0]]]
      const before=structuredClone(prior[rnd(prior.length)])
      if(i%7===0)before.reverse()
      const add=[pool[rnd(pool.length)]]
      if(i%9===0)add.push(add[0])
      const next=answer('r'+i,i%11===0?rnd(7):i,q,before,add)
      if(i%5===0)next.mutation.changes.push({kind:'set',path:['grammar','g'+i],value:'review'})
      if(i%8===0)next.mutation.changes.push({kind:'members',path:['studyDates'],add:['2026-12-09'],remove:[]})
      prior.push([...before,...add]);views.set(q,prior);rows.push(next)
      journal.accept(journal.prepare([next]))
      if(i%5===0||i===59)assert.deepEqual(journal.replay().records,reference(initial,rows))
    }
  }
})
test('compact delta validation rejects invalid refs, orphan nodes, duplicates, missing revisions and collation ties without mutation',()=>{
  const journal=new CompactMixedJournal(base(),'g')
  const a={answer:1,at:null},delta=journal.prepare([answer('a',1,'q',[a],[a])])
  for(const modify of [
    (d:CompactDelta)=>{d.nodes[0].parent=1},
    (d:CompactDelta)=>{d.nodes[0].question='foreign'},
    (d:CompactDelta)=>{d.nodes[0].revision=2},
    (d:CompactDelta)=>{d.nodes.push({...d.nodes[0],ref:2,depth:1});d.nodeCount++},
    (d:CompactDelta)=>{d.revision=2},
    (d:CompactDelta)=>{d.generation='other'},
  ]){
    const broken=structuredClone(delta);modify(broken)
    assert.throws(()=>journal.accept(broken))
    assert.equal(journal.stats().count,0)
  }
  journal.accept(delta)
  assert.throws(()=>journal.accept(delta),/boundary/)
  assert.equal(journal.stats().count,1)
  const aTie=answer('é',2,'q',[],[a]),bTie=answer('e\u0301',2,'q',[],[a])
  if(aTie.mutation.id.localeCompare(bTie.mutation.id)===0)
    assert.throws(()=>journal.accept(journal.prepare([aTie,bTie])),/Ambiguous compact order/)
  assert.equal(journal.stats().count,1)
})
test('admitted legacy source can be compacted without changing original projections or unknown valid identities',()=>{
  const initial=base(),a={answer:1,at:null},r=answer('one',1,'unknown',[a],[a])
  const source={version:1 as const,stores:learningRecordKeys.map(key=>({key,projection:JSON.stringify(initial[key]),
    rows:key==='n1-progress'?[{name:'n1-record-journal-v1:n1-progress:one',raw:JSON.stringify(r.mutation,null,2)}]:[]}))}
  const original=structuredClone(source),journal=compactAdmittedSource(source,'migration')
  assert.deepEqual(journal.replay().records,reference(initial,[r]))
  assert.deepEqual(source,original)
})
