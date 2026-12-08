import test from 'node:test'
import assert from 'node:assert/strict'
import { PrefixReader } from '../benchmarks/storage/prefix-reader.ts'
import { PrefixFixture, concentratedPrefix } from '../benchmarks/storage/prefix-fixture.ts'
import { renderCompactCheckpoint, sealCompactCheckpoint, openCompactCheckpoint } from '../benchmarks/storage/compact-prefix-checkpoint.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations, type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt, StoredProgress } from '../src/types.ts'
const a:ReadingAttempt={answer:0,at:null}, b:ReadingAttempt={answer:1,at:null},
  c:ReadingAttempt={answer:2,at:'2026-12-08T00:00:00Z'}, d:ReadingAttempt={answer:3,at:'2026-12-08T00:00:00Z'}
const operation=(id:string,clock:number,question:string,before:ReadingAttempt[],add:ReadingAttempt):StorageMutation=>({
  version:1,id,clock,changes:[{kind:'set',path:['readingAnswers',question],value:add.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[add]}],
})
const full=(base:StoredProgress,rows:StorageMutation[])=>decodeProgress(applyStorageMutations(base,rows)).value
const check=(reader:PrefixReader,base:StoredProgress,cp:ReturnType<PrefixReader['compactCheckpoint']>['checkpoint'],originals:StorageMutation[])=>{
  const expected=full(base,originals)
  assert.deepEqual(renderCompactCheckpoint(cp,base),expected)
  assert.deepEqual(reader.replayDirect(base).progress,expected)
}
test('compact checkpoint preserves non-prefix minima, repeated signatures, initial base and stale branches',async()=>{
  const f=new PrefixFixture(),reader=new PrefixReader(f.scope),base=structuredClone(initialProgress),rows:StorageMutation[]=[]
  base.readingAttempts.q=[b,b];base.readingAnswers.legacy=3;base.vocab.legacy='mastered'
  let cp=reader.compactCheckpoint(base).checkpoint
  const views:[[ReadingAttempt[],ReadingAttempt],[ReadingAttempt[],ReadingAttempt],[ReadingAttempt[],ReadingAttempt],[ReadingAttempt[],ReadingAttempt]]=[
    [[a,b,a],c],[[b,a,a],c],[[a,b,a,c],d],[[b],a],
  ]
  for(const [i,[before,add]] of views.entries()){
    f.append('q',before,add,i+1,'r'+i);rows.push(operation('r'+i,i+1,'q',before,add))
    reader.accept(f.delta(i))
    cp=reader.compactCheckpoint(base,cp).checkpoint
    check(reader,base,cp,rows)
    cp=await openCompactCheckpoint(await sealCompactCheckpoint(cp),f.scope,base)
  }
  assert.deepEqual(renderCompactCheckpoint(cp,base).readingAttempts.q,full(base,rows).readingAttempts.q)
  const previous=structuredClone(cp)
  f.append('q',[],b,0,'late');rows.push(operation('late',0,'q',[],b))
  reader.accept(f.delta(4))
  assert.throws(()=>reader.compactCheckpoint(base,cp),/Late or ambiguous/)
  assert.deepEqual(cp,previous)
  check(reader,base,reader.compactCheckpoint(base).checkpoint,rows)
})
test('incremental compact checkpoints agree with independent v1 operations across 3600 ordered branching rows',async()=>{
  let seed=0x3010
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>8}
  const choices=[a,b,c,d]
  for(let trial=0;trial<60;trial++){
    const f=new PrefixFixture(),reader=new PrefixReader(f.scope),base=structuredClone(initialProgress),rows:StorageMutation[]=[]
    base.studyDates=['2026-12-08'];base.readingAttempts.q0=[a,a,b]
    let cp=reader.compactCheckpoint(base).checkpoint,since=0
    const views=new Map<string,ReadingAttempt[][]>()
    for(let i=0;i<60;i++){
      const key='q'+random()%3,prior=views.get(key)??[[a,b,a],[b,a,a],[a,a,b]]
      const before=structuredClone(prior[random()%prior.length])
      if(i%11===0)before.reverse()
      if(i%17===0)before.splice(0,1)
      const add=choices[random()%4],id='r'+i
      f.append(key,before,add,i+1,id);rows.push(operation(id,i+1,key,before,add))
      prior.push([...before,add]);views.set(key,prior)
      if(i%5===4){
        reader.accept(f.delta(since));since=i+1
        const result=reader.compactCheckpoint(base,cp);cp=result.checkpoint
        assert.equal(result.work.rows,5)
        check(reader,base,cp,rows)
        if(i%15===14)cp=await openCompactCheckpoint(await sealCompactCheckpoint(cp),f.scope,base)
      }
    }
  }
})
test('10000 concentrated answers advance one row without expanding or scanning old before histories',async()=>{
  const {fixture:f,history}=concentratedPrefix(10000)
  const reader=new PrefixReader(f.scope);reader.accept(f.delta())
  const initial=reader.compactCheckpoint(initialProgress)
  assert.equal(initial.work.encounterVisits,9999)
  assert.equal(initial.work.minimumVisits,0)
  assert.deepEqual(renderCompactCheckpoint(initial.checkpoint,initialProgress).readingAttempts.q,history)
  const sealed=await sealCompactCheckpoint(initial.checkpoint)
  const opened=await openCompactCheckpoint(sealed,f.scope,initialProgress)
  const last=f.rows.at(-1)!
  const next={answer:2,at:'2026-12-09T00:00:00Z'}
  f.append('q',last.afterRef,next,10001,'tail')
  // A fresh reader still validates the entire compact journal on reopen.
  const fresh=new PrefixReader(f.scope);fresh.accept(f.delta())
  const advanced=fresh.compactCheckpoint(initialProgress,opened)
  assert.deepEqual(advanced.work,{rows:1,encounterVisits:1,minimumVisits:0})
  assert.deepEqual(renderCompactCheckpoint(advanced.checkpoint,initialProgress).readingAttempts.q,[...history,next])
  assert.deepEqual(renderCompactCheckpoint(advanced.checkpoint,initialProgress),fresh.replayDirect(initialProgress).progress)
  assert.equal(opened.count,10000)
  assert.throws(()=>fresh.compactCheckpoint(initialProgress,{...opened,nodeCount:9999}),/committed head/)
  await assert.rejects(openCompactCheckpoint({...sealed,nodeCount:9999},f.scope,initialProgress),/metadata/)
  await assert.rejects(openCompactCheckpoint({...sealed,payload:sealed.payload+' '},f.scope,initialProgress),/checksum/)
  await assert.rejects(openCompactCheckpoint(sealed,'lab-other',initialProgress),/scope/)
  await assert.rejects(openCompactCheckpoint(sealed,f.scope,{...initialProgress,studyDates:['2026-12-08']}),/metadata/)
})
test('positive minima stop at a previously covered endpoint, and shrink on an unrelated branch',()=>{
  const f=new PrefixFixture(),reader=new PrefixReader(f.scope)
  let ref=f.append('q',[a,a,b],c,1,'r0')
  reader.accept(f.delta())
  let cp=reader.compactCheckpoint(initialProgress).checkpoint
  for(let i=1;i<100;i++){
    ref=f.append('q',ref,c,i+1,'r'+i)
    reader.accept(f.delta(i))
    const next=reader.compactCheckpoint(initialProgress,cp)
    assert.ok(next.work.minimumVisits<=2)
    cp=next.checkpoint
  }
  f.append('q',[b],a,101,'branch');reader.accept(f.delta(100))
  cp=reader.compactCheckpoint(initialProgress,cp).checkpoint
  assert.deepEqual(renderCompactCheckpoint(cp,initialProgress),reader.replayDirect(initialProgress).progress)
})
