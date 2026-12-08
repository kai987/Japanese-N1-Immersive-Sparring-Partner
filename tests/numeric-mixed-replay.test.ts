import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOrderedStorageMutations,type StorageMutation,type StorageChange } from '../src/lib/storageMerge.ts'
import { initialProgress } from '../src/lib/progress.ts'
import type { ReadingAttempt } from '../src/types.ts'

test('numeric mixed replay preserves complete reference projection across 3600 varied journal operations',()=>{
  const a={answer:0,at:null},b={at:null,answer:1},c={answer:2,at:'2026-12-08T00:00:00Z'},
    d={at:'2026-12-08T00:00:00Z',answer:3},legacy={answer:1,at:null,legacy:{b:1,a:2}}
  const samples=[a,b,c,d,legacy]
  let seed=0x55
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>8}
  for(let trial=0;trial<60;trial++){
    const base=structuredClone(initialProgress),rows:StorageMutation[]=[],views=new Map<string,ReadingAttempt[][]>()
    base.readingAttempts.q0=[a,a,legacy];base.readingAnswers.q0=1
    for(let i=0;i<60;i++){
      const q='q'+random()%3,prior=views.get(q)??[[],[a,b,a],[b,a,a]]
      const before=structuredClone(prior[random()%prior.length])
      if(i%11===0)before.reverse()
      if(i%17===0)before.splice(0,1)
      const add=samples[random()%samples.length]
      const additions=i%9===0?[add,add]:[add]
      const changes:StorageChange[]=[
        {kind:'set',path:['readingAnswers',q],value:add.answer},
        {kind:'attempts',path:['readingAttempts',q],before,add:additions},
      ]
      if(i%4===0)changes.push({kind:'members',path:['studyDates'],add:['2026-12-08'],remove:[]})
      if(i%5===0)changes.push({kind:'set',path:['vocab','word-'+i],value:'mastered'})
      if(i%13===0)changes.push({kind:'remove',path:['grammar','old']})
      rows.push({version:1,id:'row-'+i,clock:i%7===0?random()%19:i+1,changes})
      prior.push([...before,...additions]);views.set(q,prior)
    }
    rows.sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id))
    const frozen=structuredClone({base,rows})
    const reference=applyOrderedStorageMutations(base,rows,'reference')
    const numeric=applyOrderedStorageMutations(base,rows,'numeric')
    assert.deepEqual(numeric,reference)
    assert.equal(JSON.stringify(numeric),JSON.stringify(reference),'preserve exact representative field and tie order')
    assert.deepEqual(applyOrderedStorageMutations(base,rows),reference)
    assert.deepEqual({base,rows},frozen)
  }
})
test('numeric replay keeps last equivalent representative of first encounter group and final base semantics',()=>{
  const a={answer:0,at:null},b={at:null,answer:0},c={answer:2,at:null}
  const rows:StorageMutation[]=[
    {version:1,id:'one',clock:1,changes:[{kind:'attempts',path:['readingAttempts','q'],before:[a,b],add:[c]}]},
    {version:1,id:'two',clock:2,changes:[{kind:'attempts',path:['readingAttempts','q'],before:[b,a],add:[c]}]},
    {version:1,id:'three',clock:3,changes:[{kind:'set',path:['readingAttempts','q'],value:[{answer:3,at:null}]}]},
  ]
  const ref=applyOrderedStorageMutations(initialProgress,rows,'reference')
  const result=applyOrderedStorageMutations(initialProgress,rows,'numeric')
  assert.equal(JSON.stringify(result),JSON.stringify(ref))
  assert.deepEqual(result.readingAttempts.q,[{answer:3,at:null},b,b,c,c])
})
test('numeric replay performs one canonical key read per historical occurrence even with getters',()=>{
  let reads=0
  const attempts=Array.from({length:100},(_,i):ReadingAttempt=>({get answer(){reads++;return i%4},
    at:new Date(Date.UTC(2026,11,8)+i*1000).toISOString()}))
  const rows=attempts.map((attempt,i):StorageMutation=>({version:1,id:'r'+i,clock:i,
    changes:[{kind:'attempts',path:['readingAttempts','q'],before:attempts.slice(0,i),add:[attempt]}]}))
  const value=applyOrderedStorageMutations(initialProgress,rows,'numeric')
  assert.ok(reads<=5050+100)
  assert.deepEqual(value.readingAttempts.q.map(a=>a.answer),Array.from({length:100},(_,i)=>i%4))
})
