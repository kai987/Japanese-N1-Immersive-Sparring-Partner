import test from 'node:test'
import assert from 'node:assert/strict'
import { PrefixReader } from '../benchmarks/storage/prefix-reader.ts'
import { PrefixFixture,concentratedPrefix } from '../benchmarks/storage/prefix-fixture.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt } from '../src/types.ts'

const a:ReadingAttempt={answer:0,at:null},b:ReadingAttempt={answer:1,at:null},
  c:ReadingAttempt={answer:2,at:'2026-12-08T00:00:00Z'},
  d:ReadingAttempt={answer:3,at:'2026-12-09T00:00:00Z'}
const op=(id:string,clock:number,question:string,before:ReadingAttempt[],add:ReadingAttempt):StorageMutation=>({
  version:1,id,clock,changes:[{kind:'set',path:['readingAnswers',question],value:add.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[add]}],
})
test('adaptive projection shares immutable attempt objects only for a proven safe tail',()=>{
  const f=new PrefixFixture(),r=new PrefixReader(f.scope)
  assert.equal(r.replayAdaptive().mode,'direct')
  let ref=f.append('q',[],a,1,'first')
  r.accept(f.delta());const first=r.replayAdaptive()
  assert.equal(first.mode,'tail')
  assert.equal(r.replayAdaptive().mode,'unchanged')
  ref=f.append('q',ref,c,2,'second');r.accept(f.delta(1))
  const second=r.replayAdaptive()
  assert.equal(second.mode,'tail')
  assert.equal(second.progress.readingAttempts.q[0],first.progress.readingAttempts.q[0])
  assert.equal(first.progress.readingAttempts.q.length,1)
  assert.ok(Object.isFrozen(second.progress))
  assert.ok(Object.isFrozen(second.progress.readingAttempts))
  assert.ok(Object.isFrozen(second.progress.readingAttempts.q))
  assert.ok(Object.isFrozen(second.progress.readingAttempts.q[0]))
  assert.throws(()=>second.progress.readingAttempts.q.push(d),TypeError)
  assert.throws(()=>{second.progress.readingAnswers.q=0},TypeError)
  ref=f.append('q',ref,c,3,'repeat');r.accept(f.delta(2))
  assert.equal(r.replayAdaptive().mode,'tail')
  const old=r.replayAdaptive().progress
  assert.deepEqual(old.readingAttempts.q,[a,c,c])
  // A different signature at the same sort timestamp must reconstruct
  // the original stable group order, not assume append ordering.
  ref=f.append('q',ref,{...c,answer:1},4,'same-time');r.accept(f.delta(3))
  assert.equal(r.replayAdaptive().mode,'direct')
  ref=f.append('q',ref,a,5,'older-time');r.accept(f.delta(4))
  assert.equal(r.replayAdaptive().mode,'direct')
  f.append('q',ref,d,0,'late-clock');r.accept(f.delta(5))
  assert.equal(r.replayAdaptive().mode,'direct')
  assert.deepEqual(r.replayAdaptive().progress,r.replayDirect(initialProgress).progress)
  assert.deepEqual(old.readingAttempts.q,[a,c,c])
})
test('adaptive replay rejects positive minima, late rows and multi-row deltas; recovers on a later safe tail',()=>{
  const f=new PrefixFixture(),r=new PrefixReader(f.scope)
  f.append('q',[a,b,a],c,1,'first');r.accept(f.delta())
  assert.equal(r.replayAdaptive().mode,'direct')
  f.append('q',[a,b,a,c],d,2,'positive');r.accept(f.delta(1))
  assert.equal(r.replayAdaptive().mode,'direct')
  f.append('q',[],d,3,'zero-witness');r.accept(f.delta(2))
  assert.equal(r.replayAdaptive().mode,'direct')
  f.append('q',[],d,4,'safe-repeat');r.accept(f.delta(3))
  assert.equal(r.replayAdaptive().mode,'tail')
  f.append('other',[],a,5,'other')
  f.append('q',[],d,6,'batch')
  r.accept(f.delta(4))
  assert.equal(r.replayAdaptive().mode,'direct')
  assert.deepEqual(r.replayAdaptive().progress,r.replayDirect(initialProgress).progress)
})
test('allocation-free token check respects exact ancestry, question, scope and duplicate attempts',()=>{
  const f=new PrefixFixture(),r=new PrefixReader(f.scope)
  const ref=f.append('q',[a,b,a],c,1)
  r.accept(f.delta())
  const token={scope:f.scope,question:'q',ref,depth:4}
  assert.ok(r.matchesHistory(token,[a,b,a,c]))
  assert.equal(r.matchesHistory(token,[a,a,b,c]),false)
  assert.equal(r.matchesHistory(token,[a,b,a]),false)
  assert.equal(r.matchesHistory({...token,scope:'lab-other'},[a,b,a,c]),false)
  assert.equal(r.matchesHistory({...token,question:'other'},[a,b,a,c]),false)
  assert.equal(r.matchesHistory({...token,ref:999},[a,b,a,c]),false)
  assert.ok(r.matchesHistory({scope:f.scope,question:'q',ref:0,depth:0},[]))
})
test('adaptive projection agrees with independent v1 replay for 3600 varied operations',()=>{
  let seed=0x47
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>8}
  let tails=0,directs=0
  for(let trial=0;trial<60;trial++){
    const f=new PrefixFixture(),r=new PrefixReader(f.scope),rows:StorageMutation[]=[]
    const seen=new Map<string,ReadingAttempt[][]>()
    r.replayAdaptive()
    for(let i=0;i<60;i++){
      const q='q'+random()%4
      const views=seen.get(q)??[[]]
      const before=structuredClone(views[random()%views.length])
      if(i%11===0)before.reverse()
      const add:ReadingAttempt=i%7===0?{answer:random()%4,at:null}:
        {answer:random()%4,at:new Date(Date.UTC(2026,11,8)+i*1000).toISOString()}
      const clock=i%13===0?random()%i||0:i+1
      const id='row-'+i
      f.append(q,before,add,clock,id)
      rows.push(op(id,clock,q,before,add))
      views.push([...before,add]);seen.set(q,views)
      r.accept(f.delta(i))
      const actual=r.replayAdaptive()
      if(actual.mode==='tail')tails++;else directs++
      assert.deepEqual(actual.progress,decodeProgress(applyStorageMutations(initialProgress,rows)).value)
      assert.deepEqual(actual.progress,r.replayDirect(initialProgress).progress)
    }
  }
  assert.ok(tails>0&&directs>0)
})
test('100k answer cap: safe final tail preserves all attempts and rejects any further accepted row',()=>{
  const {fixture:f,history}=concentratedPrefix(99999)
  const r=new PrefixReader(f.scope);r.accept(f.delta())
  const cold=r.replayAdaptive()
  const next:ReadingAttempt={answer:2,at:'2026-12-12T00:00:00Z'}
  const ref=f.append('q',f.rows.at(-1)!.afterRef,next,100000,'last')
  r.accept(f.delta(99999))
  const warm=r.replayAdaptive()
  assert.equal(warm.mode,'tail')
  assert.equal(warm.progress.readingAttempts.q.length,100000)
  assert.deepEqual(warm.progress.readingAttempts.q,[...history,next])
  assert.equal(cold.progress.readingAttempts.q.length,99999)
  f.append('q',ref,next,100001,'overflow')
  assert.throws(()=>r.accept(f.delta(100000)),/Inconsistent prefix delta/)
  assert.equal(r.replayAdaptive().progress,warm.progress)
})
