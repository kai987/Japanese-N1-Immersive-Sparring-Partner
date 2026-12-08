import test from 'node:test'
import assert from 'node:assert/strict'
import { AttemptArchiveBuilder,AttemptArchiveReader,attemptArchiveBudget } from '../benchmarks/storage/attempt-prefix-codec.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt } from '../src/types.ts'

const op=(id:string,clock:number,question:string,before:ReadingAttempt[],attempt:ReadingAttempt):StorageMutation=>({
  version:1,id,clock,changes:[{kind:'set',path:['readingAnswers',question],value:attempt.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[attempt]}],
})
const replay=(rows:StorageMutation[])=>decodeProgress(applyStorageMutations(initialProgress,rows)).value
test('history refs preserve exact branching views, multiplicity, equal timestamps and v1 replay semantics',()=>{
  const a={answer:1,at:null},b={answer:2,at:'2026-12-08T00:00:00Z'},c={answer:3,at:b.at}
  const rows=[op('a',1,'q',[a,a],b),op('b',2,'q',[a,a],b),op('c',3,'q',[a,b,a],c),
    op('late',1,'q',[b,a],a),op('a',4,'other',[],b),
    {version:1,id:'mark',clock:5,changes:[{kind:'set',path:['vocab','x'],value:'mastered'}]} as StorageMutation,
    {version:1,id:'remove',clock:6,changes:[{kind:'remove',path:['readingAnswers','other']}]} as StorageMutation]
  const builder=new AttemptArchiveBuilder()
  rows.forEach(row=>builder.appendLegacy(row))
  const reader=new AttemptArchiveReader(builder.serialize())
  assert.deepEqual([...reader.rows()],rows)
  assert.deepEqual(replay([...reader.rows()]),replay(rows))
  const mutable=reader.at(0)
  mutable.changes[1].before![0].answer=0
  assert.deepEqual(reader.at(0),rows[0])
  assert.equal(builder.referenceHistory([a,a]),builder.referenceHistory([a,a]))
  assert.notEqual(builder.referenceHistory([a,b]),builder.referenceHistory([b,a]))
  assert.notEqual(builder.referenceHistory([a]),builder.referenceHistory([a,a]))
})
test('known-view append shares prefixes and retains stale/concurrent views without inventing history',()=>{
  const builder=new AttemptArchiveBuilder(),expected:StorageMutation[]=[]
  const a={answer:1,at:null},b={answer:2,at:'2026-12-08T00:00:00Z'},c={answer:3,at:b.at}
  const first=builder.appendAnswer({id:'a',clock:1,question:'q',...a},0)
  expected.push(op('a',1,'q',[],a))
  const second=builder.appendAnswer({id:'b',clock:2,question:'q',...b},first)
  expected.push(op('b',2,'q',[a],b))
  // A stale tab's observed list is only [a]; it must not refer to [a,b].
  builder.appendAnswer({id:'c',clock:2,question:'q',...c},first)
  expected.push(op('c',2,'q',[a],c))
  // The actual later displayed merged history must be captured explicitly.
  const combined=replay(expected).readingAttempts.q
  const mergedRef=builder.referenceHistory(combined)
  builder.appendAnswer({id:'d',clock:3,question:'q',...a},mergedRef)
  expected.push(op('d',3,'q',combined,a))
  const reader=new AttemptArchiveReader(builder.serialize())
  assert.deepEqual(reader.history(second),[a,b])
  assert.deepEqual([...reader.rows()],expected)
  assert.deepEqual(replay([...reader.rows()]),replay(expected))
})
test('deterministic branching histories preserve every expanded mutation and the final canonical replay',()=>{
  let seed=1234567
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed}
  for(let trial=0;trial<60;trial++){
    const builder=new AttemptArchiveBuilder(),rows:StorageMutation[]=[],views:ReadingAttempt[][]=[[]]
    for(let i=0;i<60;i++){
      const before=structuredClone(views[(next()>>>8)%views.length])
      const answer={answer:(next()>>>8)%4,at:next()%2?'2026-12-08T00:00:00Z':null}
      const question='q'+((next()>>>8)%3)
      const row=op('row-'+i,(next()>>>8)%30,question,before,answer)
      rows.push(row)
      if(i%2)builder.appendLegacy(row)
      else builder.appendAnswer({id:row.id,clock:row.clock,question,...answer},builder.referenceHistory(before))
      views.push([...before,answer])
    }
    const reader=new AttemptArchiveReader(builder.serialize())
    assert.deepEqual([...reader.rows()],rows)
    assert.deepEqual(replay([...reader.rows()]),replay(rows))
  }
})
test('five thousand sequential answers grow one immutable node per answer; reopen and sample exact history',()=>{
  const builder=new AttemptArchiveBuilder(),history:ReadingAttempt[]=[]
  let ref=0
  for(let i=0;i<5000;i++){
    const answer={answer:i%4,at:new Date(Date.UTC(2026,11,8)+i*1000).toISOString()}
    ref=builder.appendAnswer({id:'answer-'+i,clock:i+1,question:'q',...answer},ref)
    history.push(answer)
  }
  assert.deepEqual(builder.stats(),{nodes:5000,rows:5000})
  const text=builder.serialize(),reader=new AttemptArchiveReader(text)
  assert.equal(reader.length,5000)
  for(const index of [0,1,2499,4999])assert.deepEqual(reader.at(index),op('answer-'+index,index+1,'q',history.slice(0,index),history[index]))
  assert.deepEqual(reader.history(ref),history)
  assert.ok(Buffer.byteLength(text)<2_500_000)
  // Full expansion is deliberately tested on a bounded 400-row subset;
  // storing all expanded 5k histories in memory would defeat the codec.
  const first400=Array.from({length:400},(_,index)=>reader.at(index))
  assert.deepEqual(replay(first400).readingAttempts.q,history.slice(0,400))
})
test('corrupt archives, invalid refs, unsupported metadata and expansion limits fail closed',()=>{
  const builder=new AttemptArchiveBuilder()
  const ref=builder.appendAnswer({id:'a',clock:1,question:'q',answer:0,at:null},0)
  const good=builder.serialize()
  assert.throws(()=>builder.extendHistory(ref+1,[]),/reference/)
  assert.throws(()=>builder.appendAnswer({id:'b',clock:2,question:'q',answer:8,at:null},ref),/Invalid new answer/)
  const row=op('unknown',2,'q',[],{answer:1,at:null})
  Object.assign(row.changes[1],{futureMetadata:true})
  assert.throws(()=>builder.appendLegacy(row),/metadata/)
  assert.equal(builder.serialize(),good)
  for(const damage of [
    (x:any)=>{x.version=2},
    (x:any)=>{x.nodes[0][0]=1},
    (x:any)=>{x.nodes[0][0]=2},
    (x:any)=>{x.nodes[0][1].answer=9},
    (x:any)=>{x.rows[0].changes[1].beforeRef=-1},
    (x:any)=>{x.rows[0].changes[1].beforeRef=99},
    (x:any)=>{x.rows[0].changes[1].path=['vocab','q']},
    (x:any)=>{x.rows[0].changes[1].add=[{answer:0,at:'bad-date'}]},
  ]){
    const parsed=JSON.parse(good);damage(parsed)
    assert.throws(()=>new AttemptArchiveReader(JSON.stringify(parsed)))
  }
  assert.throws(()=>new AttemptArchiveReader(' '.repeat(attemptArchiveBudget.serializedBytes+1)),/byte budget/)
  const reader=new AttemptArchiveReader(good)
  assert.throws(()=>reader.at(1),/index/)
  assert.throws(()=>reader.history(2),/reference/)
})
