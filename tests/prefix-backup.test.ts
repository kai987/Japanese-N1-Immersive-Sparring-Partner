import test from 'node:test'
import assert from 'node:assert/strict'
import { PrefixFixture,concentratedPrefix } from '../benchmarks/storage/prefix-fixture.ts'
import { PrefixReader,type PrefixDelta } from '../benchmarks/storage/prefix-reader.ts'
import { encodePrefixBackup,decodePrefixBackup,validatePrefixBackupSnapshot,prefixBackupLimits,boundedUtf8Length } from '../benchmarks/storage/prefix-backup.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt } from '../src/types.ts'
const a:ReadingAttempt={answer:0,at:null},b:ReadingAttempt={answer:1,at:null},
  c:ReadingAttempt={answer:2,at:'2026-12-08T00:00:00Z'},d:ReadingAttempt={answer:3,at:null}
const operation=(id:string,clock:number,question:string,before:ReadingAttempt[],add:ReadingAttempt):StorageMutation=>({
  version:1,id,clock,changes:[{kind:'set',path:['readingAnswers',question],value:add.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[add]}],
})
async function rehash(archive:string,change:(value:any)=>void){
  const envelope=JSON.parse(archive),payload=JSON.parse(envelope.payload)
  change(payload)
  envelope.payload=JSON.stringify(payload)
  envelope.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(envelope.payload))),
    b=>b.toString(16).padStart(2,'0')).join('')
  return JSON.stringify(envelope)
}
test('prefix backup roundtrip preserves exact committed nodes, IDs, timestamps, references and late canonical replay',async()=>{
  const f=new PrefixFixture(),original:StorageMutation[]=[]
  for(const [id,clock,question,before,add] of [
    ['first',10,'q1',[a,b,a],c],['stale',11,'q1',[a,b,a],c],
    ['late',1,'q1',[b,a,a],d],['other',12,'q2',[],a],
    ['Unicode-漢字',13,'q2',[a],b],
  ] as [string,number,string,ReadingAttempt[],ReadingAttempt][]){
    f.append(question,before,add,clock,id)
    original.push(operation(id,clock,question,before,add))
  }
  const snapshot=f.delta(),encoded=await encodePrefixBackup(snapshot)
  const restored=await decodePrefixBackup(encoded)
  assert.deepEqual(restored,snapshot)
  assert.equal(await encodePrefixBackup({...snapshot,nodes:[...snapshot.nodes].reverse(),rows:[...snapshot.rows].reverse()}),encoded)
  const reader=new PrefixReader(restored.scope);reader.accept(restored)
  assert.deepEqual(reader.replayDirect(initialProgress).progress,decodeProgress(applyStorageMutations(initialProgress,original)).value)
  assert.deepEqual(restored.rows.map(row=>reader.expand(row)),original)
  restored.nodes[0].attempt.answer=3
  assert.deepEqual(await decodePrefixBackup(encoded),snapshot)
  const empty=new PrefixFixture().delta()
  assert.deepEqual(await decodePrefixBackup(await encodePrefixBackup(empty)),empty)
})
test('prefix backup refuses checksum, unsupported version/base, shape, orphan, duplicate transition and oversized head',async()=>{
  const f=new PrefixFixture()
  f.append('q',[],a,1,'first');f.append('q',[],a,2,'second')
  const valid=f.delta(),encoded=await encodePrefixBackup(valid)
  const corrupt=JSON.parse(encoded);corrupt.payload+=' '
  await assert.rejects(decodePrefixBackup(JSON.stringify(corrupt)),/checksum/)
  await assert.rejects(decodePrefixBackup(JSON.stringify({...JSON.parse(encoded),version:2})),/version/)
  await assert.rejects(decodePrefixBackup(await rehash(encoded,p=>{p.base='wrong'})),/base/)
  await assert.rejects(decodePrefixBackup(await rehash(encoded,p=>{p.snapshot.rows[0].unknown=true})),/row shape/)
  await assert.rejects(decodePrefixBackup(await rehash(encoded,p=>{p.snapshot.rows[0].beforeRef=999})),/reference/)
  await assert.rejects(decodePrefixBackup(await rehash(encoded,p=>{p.snapshot.rows[1].id=p.snapshot.rows[0].id})),/Invalid prefix row/)
  const duplicate=structuredClone(valid)
  duplicate.nodes.push({...duplicate.nodes[0],ref:2,revision:2})
  duplicate.nodeCount=2;duplicate.rows[1].afterRef=2
  assert.throws(()=>validatePrefixBackupSnapshot(duplicate),/Duplicate prefix transition/)
  const orphan=structuredClone(valid)
  orphan.nodes.push({...orphan.nodes[0],question:'unused',ref:2,revision:2})
  orphan.nodeCount=2
  assert.throws(()=>validatePrefixBackupSnapshot(orphan),/Orphan prefix node/)
  assert.throws(()=>validatePrefixBackupSnapshot({...valid,count:prefixBackupLimits.rows+1}),/head/)
  const missing=structuredClone(valid);missing.rows[1].revision=1
  assert.throws(()=>validatePrefixBackupSnapshot(missing),/Missing committed prefix revision/)
  const ambiguous=new PrefixFixture()
  ambiguous.append('q',[],a,1,'é');ambiguous.append('q',[],a,1,'e\u0301')
  await assert.rejects(encodePrefixBackup(ambiguous.delta()),/Ambiguous compact replay order/)
})
test('10k concentrated history backup is compact, exact and never expands all before arrays',async()=>{
  const {fixture,history}=concentratedPrefix(10000)
  const encoded=await encodePrefixBackup(fixture.delta()),restored=await decodePrefixBackup(encoded)
  assert.ok(Buffer.byteLength(encoded)<8*1024*1024)
  assert.equal(restored.count,10000);assert.equal(restored.nodeCount,10000)
  const reader=new PrefixReader(restored.scope);reader.accept(restored)
  assert.deepEqual(reader.replayDirect(initialProgress).progress.readingAttempts.q,history)
  assert.equal(reader.replayDirect(initialProgress).stats.referencedBeforeEntries,49995000)
})


test('UTF-8 archive budget counts Unicode and malformed surrogate replacement without a full buffer',()=>{
  for(const text of ['', 'ASCII', '日本語', '😀𠮷', '\ud800', '\udc00', 'x\ud800y', 'x\udc00😀', 'é', 'a😀漢字']){
    const n=new TextEncoder().encode(text).byteLength
    assert.equal(boundedUtf8Length(text,n),n)
    if(n)assert.throws(()=>boundedUtf8Length(text,n-1),/size budget exceeded/)
  }
})
test('backup encode captures input before awaiting hash; decoded snapshots are independently owned',async()=>{
  const f=new PrefixFixture()
  f.append('q',[],a,1,'first')
  const snapshot=f.delta(),original=structuredClone(snapshot)
  const pending=encodePrefixBackup(snapshot)
  snapshot.rows[0].answer=3
  snapshot.nodes[0].attempt.answer=3
  const archive=await pending
  assert.deepEqual(await decodePrefixBackup(archive),original)
  const publicCopy=validatePrefixBackupSnapshot(original)
  publicCopy.nodes[0].attempt.answer=3
  assert.equal(original.nodes[0].attempt.answer,a.answer)
})
