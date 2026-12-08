import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { buildCheckpoint, advanceCheckpoint, renderCheckpoint, sealCheckpoint, openCheckpoint, type JournalSnapshot, type JournalRow } from '../benchmarks/storage/incremental-checkpoint.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations, type StorageMutation, type StorageChange } from '../src/lib/storageMerge.ts'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import type { StoredProgress } from '../src/types.ts'
const scope='lab-unit'
const operation=(id:string,clock:number,changes:StorageChange[]):StorageMutation=>({version:1,id,clock,changes})
const row=(mutation:StorageMutation,revision:number):JournalRow=>({scope,id:mutation.id,clock:mutation.clock,raw:JSON.stringify(mutation),revision})
const full=(base:StoredProgress,rows:JournalRow[])=>decodeProgress(applyStorageMutations(base,rows.map(r=>JSON.parse(r.raw)))).value
const data=(rows:JournalRow[],revision:number,count=rows.length):JournalSnapshot=>({rows,revision,count})
const fixtureRows=(count:number)=>learningHistory(count).entries.map(([,raw],i)=>row(JSON.parse(raw),Math.floor(i/1000)+1))
test('checkpoint preserves deferred attempt multiplicity, equal timestamps, legacy base and answer-only changes',async()=>{
  const base=structuredClone(initialProgress)
  const same={answer:1,at:null},later={answer:2,at:'2026-12-08T00:00:00Z'},tie={answer:3,at:later.at}
  base.readingAnswers.q=1;base.readingAttempts.q=[same,same]
  base.vocab['legacy']='review'
  const ops=[
    operation('a',1,[{path:['readingAttempts','q'],kind:'attempts',before:[same,same],add:[later]}]),
    operation('b',2,[{path:['readingAttempts','q'],kind:'attempts',before:[same,same],add:[later]}]),
    operation('c',3,[{path:['readingAttempts','q'],kind:'attempts',before:[same],add:[same,tie]}]),
    operation('d',4,[{path:['readingAnswers','new'],kind:'set',value:2}]),
    operation('e',5,[{path:['readingAttempts','new'],kind:'attempts',before:[],add:[later]}]),
    operation('f',6,[{path:['readingAnswers','new'],kind:'remove'},{path:['studyDates'],kind:'members',add:['2026-12-08'],remove:[]}]),
  ]
  let cp=buildCheckpoint(scope,base,data([],0)),history:JournalRow[]=[]
  for(const op of ops){
    const current=row(op,history.length+1)
    history.push(current)
    cp=advanceCheckpoint(cp,data([current],history.length,history.length))
    assert.deepEqual(renderCheckpoint(cp),full(base,history))
    cp=await openCheckpoint(await sealCheckpoint(cp),scope,base)
    assert.deepEqual(renderCheckpoint(cp),full(base,history))
  }
  assert.deepEqual(renderCheckpoint(cp).readingAttempts.q,[same,same,later,later,tie])
  assert.deepEqual(renderCheckpoint(cp).readingAttempts.new,[later])
})
test('late, unsupported, missing revisions and damaged checkpoints fail closed; rebuild from full immutable history',async()=>{
  const base=structuredClone(initialProgress),rows=fixtureRows(1000),cp=buildCheckpoint(scope,base,data(rows,1))
  const original=renderCheckpoint(cp)
  const late=row(operation('late',10,[{path:['vocab','late'],kind:'set',value:'mastered'}]),2)
  assert.throws(()=>advanceCheckpoint(cp,data([late],2,1001)),/Late operation/)
  assert.deepEqual(renderCheckpoint(cp),original)
  const rebuilt=buildCheckpoint(scope,base,data([...rows,late],2))
  assert.deepEqual(renderCheckpoint(rebuilt),full(base,[...rows,late]))
  const root=row(operation('reset',1001,[{path:[],kind:'set',value:initialProgress}]),2)
  assert.throws(()=>advanceCheckpoint(cp,data([root],2,1001)),/Unsupported mutation/)
  const invalid=row(operation('invalid',1002,[{path:['vocab','x'],kind:'set',value:'invalid'}]),2)
  assert.throws(()=>advanceCheckpoint(cp,data([invalid],2,1001)),/Unsupported mutation/)
  assert.throws(()=>advanceCheckpoint(cp,data([],2,1001)),/Inconsistent/)
  assert.throws(()=>advanceCheckpoint(cp,data([{...late,revision:3}],3,1001)),/Missing committed revision/)
  assert.throws(()=>advanceCheckpoint(cp,data([{...late,id:'fake'}],2,1001)),/envelope/)
  const sealed=await sealCheckpoint(cp)
  await assert.rejects(openCheckpoint({...sealed,payload:sealed.payload+' '},scope,base),/checksum/)
  await assert.rejects(openCheckpoint(sealed,'lab-other',base),/scope/)
  await assert.rejects(openCheckpoint(sealed,scope,{...base,vocab:{foreign:'review'}}),/base/)
  // Even a correctly checksummed incompatible schema must not be activated.
  const payload=JSON.stringify({...JSON.parse(sealed.payload),version:999})
  await assert.rejects(openCheckpoint({...sealed,payload,sha256:createHash('sha256').update(payload).digest('hex')},scope,base),/version/)
  assert.deepEqual(renderCheckpoint(await openCheckpoint(await sealCheckpoint(rebuilt),scope,base)),full(base,[...rows,late]))
})
test('deterministic differential histories match every incremental state and sealed checkpoint',async()=>{
  let seed=7919
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed}
  for(let scenario=0;scenario<40;scenario++){
    const base=structuredClone(initialProgress),rows:JournalRow[]=[]
    base.readingAttempts.q=[{answer:0,at:null},{answer:0,at:null}]
    let cp=buildCheckpoint(scope,base,data([],0))
    for(let i=1;i<=60;i++){
      const key='w'+(next()%13),question='q'+(next()%5)
      const attempt={answer:next()%4,at:next()%2?'2026-12-08T00:00:00Z':null}
      const before=(next()%3===0)?[]:[attempt,attempt]
      const changes:StorageChange[]=i%4===0?[{path:['readingAttempts',question],kind:'attempts',before,add:[attempt]}]:
        i%4===1?[{path:['vocab',key],kind:'set',value:['new','review','mastered'][next()%3]}]:
        i%4===2?[{path:['vocab',key],kind:'remove'}]:
        [{path:['studyDates'],kind:'members',add:['2026-12-08'],remove:i%2?['2026-12-08']:[]}]
      const r=row(operation('m'+i,i,changes),i)
      rows.push(r);cp=advanceCheckpoint(cp,data([r],i,i))
      assert.deepEqual(renderCheckpoint(cp),full(base,rows))
      if(i%15===0)cp=await openCheckpoint(await sealCheckpoint(cp),scope,base)
    }
  }
})
test('50k actual mixed fixture can checkpoint and advance without retaining historical row IDs',async()=>{
  const rows=fixtureRows(50000),cp=buildCheckpoint(scope,initialProgress,data(rows,50))
  assert.deepEqual(renderCheckpoint(cp),learningHistory(50000).expected)
  const sealed=await sealCheckpoint(cp)
  assert.ok(sealed.payload.length<rows.reduce((sum,r)=>sum+r.raw.length,0)/4)
  const r=row(operation('new',50001,[{path:['vocab','new'],kind:'set',value:'mastered'}]),51)
  const next=advanceCheckpoint(await openCheckpoint(sealed,scope,initialProgress),data([r],51,50001))
  assert.deepEqual(renderCheckpoint(next),full(initialProgress,[...rows,r]))
})
