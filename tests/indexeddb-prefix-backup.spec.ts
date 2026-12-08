import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import assert from 'node:assert/strict'
import { PrefixReader,type PrefixDelta,type PrefixToken } from '../benchmarks/storage/prefix-reader.ts'
import { decodePrefixBackup,validatePrefixBackupSnapshot } from '../benchmarks/storage/prefix-backup.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt } from '../src/types.ts'
const root='/__n1_idb_lab__/',route=root+'prefix-backup.html',source='lab-backup-source',target='lab-backup-target'
const modulePath=root+'benchmarks/storage/indexeddb-prefix-transactions.mjs'
const files=['benchmarks/storage/indexeddb-prefix-transactions.mjs','benchmarks/storage/prefix-backup.ts',
  'benchmarks/storage/prefix-reader.ts','benchmarks/storage/prefix-direct-replay.ts','benchmarks/storage/compact-prefix-checkpoint.ts',
  'benchmarks/storage/incremental-checkpoint.ts','src/lib/progress.ts','src/lib/storageMerge.ts']
async function install(context:BrowserContext){
  const modules=new Map(await Promise.all(files.map(async file=>{
    const source=await readFile(new URL('../'+file,import.meta.url),'utf8')
    return [root+file,file.endsWith('.ts')?stripTypeScriptTypes(source,{mode:'strip'}):source] as const
  })))
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:'<!doctype html><title>Disposable prefix backup lab</title>'})
    const body=modules.get(path)
    return body===undefined?request.fulfill({status:404,body:'Not found'}):request.fulfill({contentType:'text/javascript',body})
  })
}
type Answer=ReadingAttempt&{id:string;clock:number}
type Commit={revision:number;count:number;nodeCount:number;added:number;view:PrefixToken}
const a=(id:string,clock:number,answer=1,at:string|null=null):Answer=>({id,clock,answer,at})
const append=(page:Page,scope:string,question:string,before:PrefixToken|ReadingAttempt[],answers:Answer[]):Promise<Commit>=>
  page.evaluate(async({modulePath,scope,question,before,answers})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.appendSequence(scope,question,before,answers)}finally{db.close()}
  },{modulePath,scope,question,before,answers})
const read=(page:Page,scope:string):Promise<PrefixDelta>=>page.evaluate(async({modulePath,scope})=>{
  const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
  try{return await db.readSince(scope,0)}finally{db.close()}
},{modulePath,scope})
const backup=(page:Page,scope:string):Promise<string>=>page.evaluate(async({modulePath,scope})=>{
  const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
  try{return await db.exportBackup(scope)}finally{db.close()}
},{modulePath,scope})
const restore=(page:Page,archive:string,scope:string,abortBeforeCommit=false)=>page.evaluate(async({modulePath,archive,scope,abortBeforeCommit})=>{
  const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
  try{return await db.restoreBackup(archive,scope,{abortBeforeCommit})}finally{db.close()}
},{modulePath,archive,scope,abortBeforeCommit})
function relocate(snapshot:PrefixDelta,scope:string):PrefixDelta{
  return {...snapshot,scope,nodes:snapshot.nodes.map(node=>({...node,scope})),rows:snapshot.rows.map(row=>({...row,scope}))}
}
async function checkRestored(page:Page,original:PrefixDelta,scope:string){
  const snapshot=validatePrefixBackupSnapshot(await read(page,scope))
  expect(snapshot).toEqual(relocate(original,scope))
  const old=new PrefixReader(original.scope),fresh=new PrefixReader(scope)
  old.accept(original);fresh.accept(snapshot)
  expect(fresh.replayDirect(initialProgress).progress).toEqual(old.replayDirect(initialProgress).progress)
  return fresh
}
async function injectHiddenRow(page:Page,scope:string){
  await page.evaluate(async scope=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const r=indexedDB.open('n1-attempt-prefix-tx-lab-v1',1)
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
    })
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('rows','readwrite')
        tx.objectStore('rows').add({scope,id:'hidden',revision:999,clock:0,question:'q',answer:0,at:null,beforeRef:0,afterRef:1})
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
      })
    }finally{db.close()}
  },scope)
}
test('IndexedDB prefix backup: lossless export, fresh-scope restore, abort, collisions and continued editing',async({page,context,browser})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route)
  const base=[{answer:0,at:null},{answer:1,at:null}]
  const first=a('first',10,2),second=a('second',11,3),stale=a('stale',12,2)
  await append(page,source,'q1',base,[first,second])
  await append(page,source,'q1',base,[stale])
  await append(page,source,'q1',[],[a('late',1,0)])
  await append(page,source,'q2',[],[a('other',13,1)])
  const archive=await backup(page,source),original=await decodePrefixBackup(archive)
  expect(original).toEqual(validatePrefixBackupSnapshot(await read(page,source)))
  expect(original.revision).toBe(4);expect(original.count).toBe(5)
  const firstNode=original.rows.find(row=>row.id==='first')!
  expect(original.rows.find(row=>row.id==='stale')!.afterRef).toBe(firstNode.afterRef)
  await expect(restore(page,archive,target,true)).rejects.toThrow(/Injected prefix backup restore abort/)
  expect(await read(page,target)).toMatchObject({count:0,revision:0,nodeCount:0,nodes:[],rows:[]})
  await restore(page,archive,target)
  const reader=await checkRestored(page,original,target)
  const current=reader.replayDirect(initialProgress).progress
  const v1=relocate(original,target).rows.map(row=>reader.expand(row))
  assert.deepEqual(current,decodeProgress(applyStorageMutations(initialProgress,v1)).value)
  await expect(restore(page,archive,target)).rejects.toThrow(/destination is not empty/)
  const exactRetry=await append(page,target,'q1',base,[first])
  expect(exactRetry.added).toBe(0);expect(exactRetry.count).toBe(original.count)
  await expect(append(page,target,'q1',base,[{...first,answer:1}])).rejects.toThrow(/Conflicting answer ID/)
  await append(page,target,'q2',current.readingAttempts.q2,[a('new',14,3)])
  expect((await read(page,target)).count).toBe(6)
  expect(await backup(page,source)).toBe(archive)
  // An archive is portable to a completely new browser context, including
  // the original scope. No source DB or derived checkpoint is required.
  const fresh=await browser.newContext()
  try{
    await install(fresh)
    const restoredPage=await fresh.newPage();await restoredPage.goto(page.url())
    await restore(restoredPage,archive,source)
    await checkRestored(restoredPage,original,source)
    expect(await backup(restoredPage,source)).toBe(archive)
    expect(await restoredPage.evaluate(()=>localStorage.length)).toBe(0)
  }finally{await fresh.close()}
  const corrupt=JSON.parse(archive);corrupt.payload+=' '
  await expect(restore(page,JSON.stringify(corrupt),'lab-corrupt')).rejects.toThrow(/checksum/)
  expect((await read(page,'lab-corrupt')).count).toBe(0)
  // Primary-key enumeration catches a malformed hidden row that the
  // revision-index reader would miss. An occupied target is never reset.
  await injectHiddenRow(page,'lab-hidden')
  expect((await read(page,'lab-hidden')).count).toBe(0)
  await expect(backup(page,'lab-hidden')).rejects.toThrow(/Incomplete prefix backup snapshot/)
  await expect(restore(page,archive,'lab-hidden')).rejects.toThrow(/destination is not empty/)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const raced=await Promise.allSettled([restore(page,archive,'lab-raced'),restore(peer,archive,'lab-raced')])
    expect(raced.filter(r=>r.status==='fulfilled')).toHaveLength(1)
    expect(raced.filter(r=>r.status==='rejected')).toHaveLength(1)
    await checkRestored(page,original,'lab-raced')
  }finally{await peer.close()}
  // A valid empty backup is also a deliberately occupied target.
  const empty=await backup(page,'lab-empty-source')
  await restore(page,empty,'lab-empty-target')
  await expect(restore(page,archive,'lab-empty-target')).rejects.toThrow(/destination is not empty/)
  expect(await page.evaluate(()=>localStorage.length)).toBe(0)
  console.log('N1 prefix backup recovery: '+JSON.stringify({browser:context.browser()?.browserType().name(),
    rows:original.count,nodes:original.nodeCount,atomicAbort:true,portable:true,exactRetry:true,
    conflictRejected:true,hiddenRowRejected:true,concurrentRestoreRejected:true,legacyUntouched:true}))
})
test('IndexedDB prefix archive scale: 5000 answers, compact backup and atomic portable restore',async({page,context,browserName})=>{
  test.skip(browserName!=='chromium','Large observational test runs in Chromium only')
  test.setTimeout(180000)
  await install(context);await page.goto(route)
  const count=5000,answers=Array.from({length:count},(_,i)=>a('seed-'+i,i+1,i%4,new Date(Date.UTC(2026,11,7)+1000*i).toISOString()))
  const seedStart=performance.now()
  await page.evaluate(async({modulePath,source,answers})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{
      let before:any=[]
      for(let i=0;i<answers.length;i+=500)before=(await db.appendSequence(source,'q',before,answers.slice(i,i+500))).view
    }finally{db.close()}
  },{modulePath,source,answers})
  const seedMs=performance.now()-seedStart,exportStart=performance.now(),archive=await backup(page,source),exportMs=performance.now()-exportStart
  const verifyStart=performance.now(),original=await decodePrefixBackup(archive),verifyMs=performance.now()-verifyStart
  const restoreStart=performance.now();await restore(page,archive,target);const restoreMs=performance.now()-restoreStart
  await page.reload()
  const reader=await checkRestored(page,original,target)
  expect(reader.replayDirect(initialProgress).progress.readingAttempts.q).toEqual(answers.map(({answer,at})=>({answer,at})))
  expect(original.count).toBe(count);expect(original.nodeCount).toBe(count)
  expect(Buffer.byteLength(archive)).toBeLessThan(8*1024*1024)
  expect(await page.evaluate(()=>localStorage.length)).toBe(0)
  console.log('N1 prefix backup scale: '+JSON.stringify({count,archiveBytes:Buffer.byteLength(archive),seedMs,exportMs,verifyMs,restoreMs,
    scope:'One real Chromium lab export and atomic restore. Elapsed includes browser transport and validation; no production migration or physical disk size claim.'}))
})
