import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PrefixReader,type PrefixDelta,type PrefixToken,type PrefixRow } from '../benchmarks/storage/prefix-reader.ts'
import { buildCheckpoint,advanceCheckpoint,renderCheckpoint,sealCheckpoint,openCheckpoint,type CheckpointEnvelope } from '../benchmarks/storage/incremental-checkpoint.ts'
import { renderCompactCheckpoint,sealCompactCheckpoint,openCompactCheckpoint } from '../benchmarks/storage/compact-prefix-checkpoint.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt } from '../src/types.ts'
const root='/__n1_idb_lab__/',route=root+'prefix.html',modulePath=root+'prefix.mjs',scope='lab-prefix',q='q'
type Answer=ReadingAttempt&{id:string;clock:number}
type Commit={scope:string;revision:number;count:number;nodeCount:number;added:number;newNodes:number;view:PrefixToken;receipts:PrefixRow[]}
const a=(id:string,clock:number,answer=1,at:string|null=null):Answer=>({id,clock,answer,at})
const replay=(rows:StorageMutation[])=>decodeProgress(applyStorageMutations(initialProgress,rows)).value
async function install(context:BrowserContext){
  const body=await readFile(new URL('../benchmarks/storage/indexeddb-prefix-transactions.mjs',import.meta.url),'utf8')
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:'<!doctype html><title>Disposable prefix transaction lab</title>'})
    if(path===modulePath)return request.fulfill({contentType:'text/javascript',body})
    return request.fulfill({status:404,body:'Not found'})
  })
}
function append(page:Page,before:PrefixToken|ReadingAttempt[],answers:Answer[],abortBeforeCommit=false,question=q):Promise<Commit>{
  return page.evaluate(async({scope,question,before,answers,abortBeforeCommit,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.appendSequence(scope,question,before,answers,{abortBeforeCommit})}finally{db.close()}
  },{scope,question,before,answers,abortBeforeCommit,modulePath})
}
function read(page:Page,since=0):Promise<PrefixDelta>{
  return page.evaluate(async({scope,since,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.readSince(scope,since)}finally{db.close()}
  },{scope,since,modulePath})
}
function save(page:Page,envelope:CheckpointEnvelope,nodeCount:number,abortBeforeCommit=false):Promise<boolean>{
  return page.evaluate(async({envelope,nodeCount,abortBeforeCommit,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.saveCheckpoint(envelope,nodeCount,{abortBeforeCommit})}finally{db.close()}
  },{envelope,nodeCount,abortBeforeCommit,modulePath})
}
function load(page:Page):Promise<{head:{revision:number;count:number;nodeCount:number};checkpoint:(CheckpointEnvelope&{nodeCount:number})|null}>{
  return page.evaluate(async({scope,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.loadCheckpoint(scope)}finally{db.close()}
  },{scope,modulePath})
}
test('IndexedDB prefix transactions: atomic nodes and rows, exact retry, concurrent observed views and checkpoint CAS',async({page,context})=>{
  test.setTimeout(90000)
  await install(context)
  await page.goto(route)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const first=await append(page,[],[a('first',1)])
    expect(first).toMatchObject({revision:1,count:1,nodeCount:1,added:1,newNodes:1})
    expect(await append(peer,[],[a('first',1)])).toMatchObject({revision:1,count:1,nodeCount:1,added:0,newNodes:0})
    const reader=new PrefixReader(scope),baseline=await read(page)
    reader.accept(baseline)
    const cp=buildCheckpoint(scope,initialProgress,reader.checkpointDelta(baseline))
    const original=await sealCheckpoint(cp)
    expect(await save(page,original,1)).toBe(true)
    // Actual transaction abort after node and row insertions and head put.
    await assert.rejects(append(page,first.view,[a('aborted',2,0)],true),/Injected prefix transaction abort/)
    expect(await read(peer)).toEqual(baseline)
    // Conflict after earlier queued new row: both row and new prefix rollback.
    await assert.rejects(append(peer,first.view,[a('queued',2,3),a('first',3,0)]),/Conflicting answer ID/)
    expect(await read(page)).toEqual(baseline)
    await assert.rejects(append(peer,{...first.view,depth:2},[a('bad',2)]),/Observed view token/)
    await assert.rejects(append(peer,{...first.view,scope:'lab-other'},[a('bad',2)]),/Invalid observed view token/)
    await assert.rejects(append(peer,{...first.view,question:'other'},[a('bad',2)],false,'other'),/Observed view token/)
    // Same displayed history and exact same answer/time, different IDs.
    // The extension node can be shared; both operations must survive.
    const results=await Promise.all([append(page,first.view,[a('b',2,2)]),append(peer,first.view,[a('c',2,2)])])
    expect(results.map(x=>x.revision).sort((a,b)=>a-b)).toEqual([2,3])
    expect(results[0].view).toEqual(results[1].view)
    const delta=await read(page,1)
    expect(delta.rows).toHaveLength(2);expect(delta.nodes).toHaveLength(1)
    const corrupted=structuredClone(delta)
    corrupted.nodes[0].parent=999
    assert.throws(()=>reader.accept(corrupted),/Invalid prefix node/)
    expect(reader.stats()).toEqual({revision:1,count:1,nodeCount:1})
    reader.accept(delta)
    const next=advanceCheckpoint(cp,reader.checkpointDelta(delta))
    const merged=renderCheckpoint(next)
    expect(merged.readingAttempts.q).toEqual([{answer:1,at:null},{answer:2,at:null},{answer:2,at:null}])
    expect(merged).toEqual(replay([...baseline.rows,...delta.rows].map(row=>reader.expand(row))))
    expect(reader.replayDirect(initialProgress).progress).toEqual(merged)
    expect(await save(page,original,1)).toBe(false)
    const sealed=await sealCheckpoint(next)
    expect(await save(page,sealed,999)).toBe(false)
    await assert.rejects(save(page,sealed,2,true),/Injected prefix checkpoint abort/)
    expect((await load(page)).checkpoint).toEqual({...original,nodeCount:1})
    expect(await save(peer,sealed,2)).toBe(true)
    await page.reload()
    const restored=await load(page)
    expect(restored.head).toMatchObject({revision:3,count:3,nodeCount:2})
    const opened=await openCheckpoint(restored.checkpoint!,scope,initialProgress)
    // Recapture the ACTUAL merged view, not either tab's returned extension.
    const fourth=await append(page,merged.readingAttempts.q,[a('d',3,3)])
    expect(fourth).toMatchObject({revision:4,count:4,nodeCount:4,added:1,newNodes:2})
    const tail=await read(peer,3)
    expect(tail.rows).toHaveLength(1);expect(tail.nodes).toHaveLength(2)
    reader.accept(tail)
    const latest=advanceCheckpoint(opened,reader.checkpointDelta(tail))
    expect(renderCheckpoint(latest).readingAttempts.q).toEqual([...merged.readingAttempts.q,{answer:3,at:null}])
    const all=await read(page),fresh=new PrefixReader(scope);fresh.accept(all)
    expect(renderCheckpoint(latest)).toEqual(replay(all.rows.map(row=>fresh.expand(row))))
    expect(fresh.replayDirect(initialProgress).progress).toEqual(renderCheckpoint(latest))
    expect(await save(page,await sealCheckpoint(latest),all.nodeCount)).toBe(true)
    expect(await read(page,4)).toMatchObject({revision:4,count:4,nodeCount:4,nodes:[],rows:[]})
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 prefix transaction: '+JSON.stringify({browser:context.browser()?.browserType().name(),rows:4,nodes:4,
      abortRolledBack:true,conflictRolledBack:true,retryIdempotent:true,concurrentAttempts:2,sharedNode:true,
      actualMergedViewCaptured:true,staleCheckpointRejected:true,checkpointAbortPreserved:true,legacyUntouched:true}))
  }finally{await peer.close()}
})
test('IndexedDB prefix transactions: sealed compact checkpoint, stale CAS, abort and reopen',async({page,context})=>{
  await install(context);await page.goto(route)
  const first=await append(page,[{answer:0,at:null},{answer:1,at:null}],[a('first',1,2)])
  const reader=new PrefixReader(scope);reader.accept(await read(page))
  const prior=reader.compactCheckpoint(initialProgress).checkpoint
  const sealed=await sealCompactCheckpoint(prior)
  expect(await save(page,sealed,prior.nodeCount)).toBe(true)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    await append(peer,first.view,[a('next',2,3)])
    reader.accept(await read(page,prior.revision))
    const next=reader.compactCheckpoint(initialProgress,prior)
    expect(next.work.rows).toBe(1)
    expect(next.work.minimumVisits).toBeLessThanOrEqual(2)
    const updated=await sealCompactCheckpoint(next.checkpoint)
    expect(await save(page,sealed,prior.nodeCount)).toBe(false)
    await assert.rejects(save(peer,updated,next.checkpoint.nodeCount,true),/Injected prefix checkpoint abort/)
    expect((await load(page)).checkpoint).toEqual(sealed)
    await page.reload()
    const reopened=await load(page)
    const saved=await openCompactCheckpoint(reopened.checkpoint!,scope,initialProgress)
    const fresh=new PrefixReader(scope),all=await read(page);fresh.accept(all)
    const restored=fresh.compactCheckpoint(initialProgress,saved)
    expect(restored.work.rows).toBe(1)
    expect(renderCompactCheckpoint(restored.checkpoint,initialProgress)).toEqual(replay(all.rows.map(row=>fresh.expand(row))))
    expect(renderCompactCheckpoint(restored.checkpoint,initialProgress)).toEqual(fresh.replayDirect(initialProgress).progress)
    expect(await save(page,await sealCompactCheckpoint(restored.checkpoint),all.nodeCount)).toBe(true)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
  }finally{await peer.close()}
})
test('IndexedDB prefix scale: 5000 sequential answers persist in linear nodes and read one committed delta',async({page,context,browserName})=>{
  test.skip(browserName!=='chromium','Large observational test runs in Chromium only')
  test.setTimeout(180000)
  await install(context)
  await page.goto(route)
  const count=5000,answers=Array.from({length:count},(_,i)=>a('answer-'+i,i+1,i%4,new Date(Date.UTC(2026,11,8)+i*1000).toISOString()))
  let before:PrefixToken|ReadingAttempt[]=[],last:Commit|undefined
  const started=performance.now()
  for(let i=0;i<count;i+=500){last=await append(page,before,answers.slice(i,i+500));before=last.view}
  const seedMs=performance.now()-started
  expect(last).toMatchObject({count,nodeCount:count,revision:10})
  await page.reload()
  const readStarted=performance.now(),all=await read(page),readMs=performance.now()-readStarted
  const reader=new PrefixReader(scope),acceptStarted=performance.now();reader.accept(all);const acceptMs=performance.now()-acceptStarted
  expect(reader.stats()).toEqual({revision:10,count,nodeCount:count})
  expect(reader.history(last!.view)).toEqual(answers.map(({answer,at})=>({answer,at})))
  const directSamples:number[]=[]
  for(let i=0;i<5;i++){
    const start=performance.now(),restored=reader.replayDirect(initialProgress)
    directSamples.push(performance.now()-start)
    expect(restored.progress.readingAttempts.q).toEqual(answers.map(({answer,at})=>({answer,at})))
    expect(restored.stats.referencedBeforeEntries).toBe(count*(count-1)/2)
    expect(restored.stats.coverageVisits).toBeLessThanOrEqual(count)
  }
  const directReplayMedianMs=[...directSamples].sort((a,b)=>a-b)[2]
  const ordered=[...all.rows].sort((a,b)=>a.clock-b.clock)
  for(const i of [0,1,2499,4999]){
    const mutation=reader.expand(ordered[i])
    expect(mutation.changes[1].before).toEqual(answers.slice(0,i).map(({answer,at})=>({answer,at})))
    expect(mutation.changes[1].add).toEqual([{answer:answers[i].answer,at:answers[i].at}])
  }
  // Refuse accidental quadratic mass expansion; bounded complete prefix
  // and one long tail still reconstruct correctly.
  assert.throws(()=>reader.checkpointDelta(all),/Expanded checkpoint batch/)
  expect(replay(ordered.slice(0,400).map(row=>reader.expand(row))).readingAttempts.q)
    .toEqual(answers.slice(0,400).map(({answer,at})=>({answer,at})))
  const compactPrior=reader.compactCheckpoint(initialProgress).checkpoint
  const compactSealed=await sealCompactCheckpoint(compactPrior)
  expect(await save(page,compactSealed,all.nodeCount)).toBe(true)
  const newAnswer=a('extra',count+1,2,'2026-12-09T00:00:00.000Z')
  const appendStarted=performance.now(),extra=await append(page,last!.view,[newAnswer]),appendMs=performance.now()-appendStarted
  const deltaStarted=performance.now(),tail=await read(page,10),deltaMs=performance.now()-deltaStarted
  expect(extra).toMatchObject({count:count+1,nodeCount:count+1,added:1,newNodes:1})
  expect(tail.nodes).toHaveLength(1);expect(tail.rows).toHaveLength(1)
  reader.accept(tail)
  expect(reader.expand(tail.rows[0]).changes[1].before).toHaveLength(count)
  expect(reader.history(extra.view)).toHaveLength(count+1)
  const compactStart=performance.now(),compactNext=reader.compactCheckpoint(initialProgress,compactPrior),compactAdvanceMs=performance.now()-compactStart
  const compactRenderStart=performance.now(),compactProjection=renderCompactCheckpoint(compactNext.checkpoint,initialProgress),compactRenderMs=performance.now()-compactRenderStart
  expect(compactNext.work).toEqual({rows:1,encounterVisits:1,minimumVisits:0})
  const fullCompact=reader.replayDirect(initialProgress)
  expect(compactProjection).toEqual(fullCompact.progress)
  expect(await save(page,await sealCompactCheckpoint(compactNext.checkpoint),tail.nodeCount)).toBe(true)
  expect(fullCompact.progress.readingAttempts.q).toEqual([...answers,newAnswer].map(({answer,at})=>({answer,at})))
  const bytes=Buffer.byteLength(JSON.stringify({nodes:all.nodes,rows:all.rows}))
  expect(bytes).toBeLessThan(4*1024*1024)
  let prior=0,legacy=0
  for(const answer of answers){
    const value={answer:answer.answer,at:answer.at}
    const row={version:1,id:answer.id,clock:answer.clock,changes:[
      {kind:'set',path:['readingAnswers',q],value:answer.answer},{kind:'attempts',path:['readingAttempts',q],before:[],add:[value]}]}
    legacy+=Buffer.byteLength(JSON.stringify(row))+prior+Math.max(0,answer.clock-2)
    prior+=Buffer.byteLength(JSON.stringify(value))
  }
  expect(await page.evaluate(()=>localStorage.length)).toBe(0)
  console.log('N1 prefix transaction scale: '+JSON.stringify({count,nodes:all.nodeCount,rows:all.count,compactTransportJsonBytes:bytes,
    legacyRawJsonBytes:legacy,seedMs,readMs,acceptMs,appendMs,deltaMs,directReplayMedianMs,directSamples,compactAdvanceMs,compactRenderMs,compactWork:compactNext.work,compactCheckpointBytes:Buffer.byteLength(compactSealed.payload),deltaRows:tail.rows.length,deltaNodes:tail.nodes.length,
    scope:'Real IDB lab, Playwright elapsed transport/transaction. JSON sizes exclude database overhead; not physical disk bytes or production save/paint latency.'}))
})
