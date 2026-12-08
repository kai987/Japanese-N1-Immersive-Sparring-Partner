import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,decodeStorageMutation,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { StoredProgress } from '../src/types.ts'

const root='/__n1_idb_lab__/'
const setup=root+'setup.html',route=root+'session.html',scope='lab-session'
const modulePath=root+'benchmarks/storage/indexeddb-prototype.mjs'
const html='<!doctype html><html lang="en"><meta charset="utf-8"><title>Disposable IndexedDB learning session</title><body>'+
  '<h1>IndexedDB learning lab</h1><p id="session-state" data-phase="loading" role="status">Loading</p>'+
  '<p>Vocabulary: <output id="mark-value">new</output></p><p>Attempts: <output id="attempt-count">0</output></p>'+
  '<p>Study days: <output id="date-count">0</output></p>'+
  '<button data-intent="mastered" disabled>Mark mastered</button><button data-intent="review" disabled>Mark review</button>'+
  '<button data-intent="answer" disabled>Submit answer</button><button data-intent="date" disabled>Record study day</button>'+
  '<button id="retry" disabled>Retry save</button><button id="refresh" disabled>Refresh records</button>'+
  '<p id="error" role="alert"></p><p id="recovery"></p>'+
  '<script type="module" src="'+root+'benchmarks/storage/indexeddb-session-ui.mjs"></script></body></html>'
const files=['benchmarks/storage/indexeddb-prototype.mjs','benchmarks/storage/indexeddb-session-lab.mjs',
  'benchmarks/storage/indexeddb-session-ui.mjs','benchmarks/storage/incremental-checkpoint.ts',
  'src/lib/progress.ts','src/lib/storageMerge.ts','src/lib/sharedStorage.ts','src/lib/journalValidationCache.ts']
async function install(context:BrowserContext){
  const modules=new Map(await Promise.all(files.map(async file=>{
    const source=await readFile(new URL('../'+file,import.meta.url),'utf8')
    return [root+file,file.endsWith('.ts')?stripTypeScriptTypes(source,{mode:'strip'}):source] as const
  })))
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===setup)return request.fulfill({contentType:'text/html',body:'<!doctype html><title>Lab seed</title>'})
    if(path===route)return request.fulfill({contentType:'text/html',body:html})
    const body=modules.get(path)
    return body===undefined?request.fulfill({status:404,body:'Not found'}):request.fulfill({contentType:'text/javascript',body})
  })
}
async function seed(page:Page,count:number){
  const fixture=learningHistory(count)
  await page.goto(setup)
  await page.evaluate(async({scope,rows,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openJournalLab()
    try{for(let i=0;i<rows.length;i+=1000)await db.append(scope,rows.slice(i,i+1000),{broadcast:false})}finally{db.close()}
  },{scope,rows:fixture.entries.map(([,raw])=>raw),modulePath})
  return fixture
}
const state=(page:Page)=>page.locator('#session-state')
type View={phase:string;revision:number;count:number;mode:string;cache:string;pending:number;progress:StoredProgress;recovery:string}
const view=(page:Page):Promise<View>=>page.evaluate(()=>(window as unknown as {labSession:{getState:()=>View}}).labSession.getState())
type Action={id:number;kind:string;elapsedMs:number;phase:string;revision:number;count:number;metrics:{elapsedMs:number;appendMs:number;readRows:number}}
async function click(page:Page,name:string):Promise<Action>{
  const before=await page.evaluate(()=>(window as unknown as {labAction:Action|null}).labAction?.id??0)
  await page.getByRole('button',{name,exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>(window as unknown as {labAction:Action|null}).labAction?.id??0)).toBeGreaterThan(before)
  const action=await page.evaluate(()=>(window as unknown as {labAction:Action}).labAction)
  expect(action.elapsedMs).toBeGreaterThanOrEqual(0)
  return action
}
async function append(page:Page,mutation:StorageMutation,broadcast=false){
  return page.evaluate(async({scope,raw,modulePath,broadcast})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openJournalLab()
    try{return await db.append(scope,[raw],{broadcast})}finally{db.close()}
  },{scope,raw:JSON.stringify(mutation),modulePath,broadcast})
}
async function full(page:Page){
  const rows=await page.evaluate(async({scope,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openJournalLab()
    try{return (await db.readSince(scope,0)).rows as {raw:string}[]}finally{db.close()}
  },{scope,modulePath})
  const mutations=rows.map(row=>{
    const decoded=decodeStorageMutation(JSON.parse(row.raw));assert.ok(decoded);return decoded
  })
  const result=decodeProgress(applyStorageMutations(initialProgress,mutations))
  assert.equal(result.recovered,false)
  return {count:rows.length,progress:result.value,mutations}
}
async function corrupt(page:Page){
  await page.evaluate(async scope=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const r=indexedDB.open('n1-indexeddb-journal-lab-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
    })
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints'),r=store.get(scope)
        r.onsuccess=()=>store.put({...r.result,payload:r.result.payload+' '})
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
      })
    }finally{db.close()}
  },scope)
}
const fault=(page:Page,kind:'failNextAppend'|'failNextCheckpoint')=>page.evaluate(kind=>
  (window as unknown as {labSession:Record<string,()=>void>}).labSession[kind](),kind)

test('IndexedDB session UI: automatic recovery, offline retry and cross-tab committed state',async({page,context})=>{
  test.setTimeout(120_000)
  await install(context)
  const fixture=await seed(page,1000)
  await page.goto(route+'?auto=0')
  await expect(state(page)).toHaveAttribute('data-phase','ready')
  expect((await view(page)).mode).toBe('full')
  expect((await view(page)).progress).toEqual(fixture.expected)
  await page.reload()
  await expect(state(page)).toHaveAttribute('data-phase','ready')
  expect((await view(page)).mode).toBe('checkpoint')
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    await expect(state(peer)).toHaveAttribute('data-phase','ready')
    await page.bringToFront()
    await context.setOffline(true)
    try{
      await fault(page,'failNextAppend')
      const failed=await click(page,'Mark mastered')
      expect(failed.phase).toBe('write-failed')
      await expect(state(page)).toHaveAttribute('data-pending','1')
      expect((await full(page)).count).toBe(1000)
      expect((await view(page)).progress.vocab['lab-card']).toBeUndefined()
      const retry=await click(page,'Retry save')
      expect(retry.phase).toBe('ready')
      await expect(state(page)).toHaveAttribute('data-pending','0')
      await expect(page.locator('#mark-value')).toHaveText('mastered')
      await expect(peer.locator('#mark-value')).toHaveText('mastered')
      // A committed answer survives a genuinely aborted derived-cache write.
      await fault(page,'failNextCheckpoint')
      const answer=await click(page,'Submit answer')
      expect(answer.phase).toBe('ready')
      expect((await view(page)).cache).toBe('write-failed')
      expect((await full(page)).count).toBe(1002)
      await expect(peer.locator('#attempt-count')).toHaveText(String(fixture.expected.readingAttempts['stress-q-0'].length+1))
      const current=await full(page)
      expect((await view(page)).progress).toEqual(current.progress)
    }finally{await context.setOffline(false)}
    // The disabled-notification session misses the new committed operation
    // until reopen; a persisted old checkpoint plus actual tail suffices.
    const late:StorageMutation={version:1,id:'late-session',clock:1,changes:[{path:['vocab','late-session'],kind:'set',value:'mastered'}]}
    await append(peer,late)
    await page.reload()
    await expect(state(page)).toHaveAttribute('data-phase','ready')
    expect((await view(page)).mode).toBe('full-rebuild')
    expect((await view(page)).progress).toEqual((await full(page)).progress)
    await corrupt(peer)
    await page.reload()
    await expect(state(page)).toHaveAttribute('data-phase','ready')
    expect((await view(page)).mode).toBe('full-rebuild')
    expect((await view(page)).recovery).toContain('checksum')
    expect((await view(page)).progress).toEqual((await full(page)).progress)
    // An unsupported but valid whole-map operation takes the original full
    // recovery path. Never interpret it as a safe incremental update.
    await append(peer,{version:1,id:'unsupported-map',clock:Date.now()*1000+1000000,changes:[{path:['vocab'],kind:'set',value:{'lab-card':'review'}}]})
    await click(page,'Refresh records')
    expect((await view(page)).mode).toBe('full-fallback')
    expect((await view(page)).progress).toEqual((await full(page)).progress)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 IndexedDB session recovery: '+JSON.stringify({browser:context.browser()?.browserType().name(),offlineRetry:true,
      failedAppendNotCommitted:true,checkpointAbortPreservedCommit:true,peerSynchronized:true,lateRebuilt:true,
      corruptRebuilt:true,unsupportedFullFallback:true,legacyUntouched:true,rows:(await full(page)).count}))
  }finally{await peer.close()}
})

// Actual UI actions in fresh Chromium contexts, not a benchmark of the
// production React UI. A peer observes each committed change. Seed once,
// then five rounds each of mark, answer and date; no timing release gates.
for(const count of [10000,50000])test('IndexedDB lab UI scale: '+count+' rows, click to paint and peer observation',async({page,context,browserName})=>{
  test.skip(browserName!=='chromium','Large observational benchmark runs in Chromium only')
  test.setTimeout(180_000)
  await install(context)
  const seedStarted=performance.now(),fixture=await seed(page,count),seedMs=performance.now()-seedStarted
  const coldStart=performance.now()
  await page.goto(route+'?auto=0')
  await expect(state(page)).toHaveAttribute('data-phase','ready',{timeout:90000})
  const coldMs=performance.now()-coldStart
  expect((await view(page)).progress).toEqual(fixture.expected)
  const warmStart=performance.now()
  await page.reload()
  await expect(state(page)).toHaveAttribute('data-phase','ready')
  const warmMs=performance.now()-warmStart
  expect((await view(page)).mode).toBe('checkpoint')
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    await expect(state(peer)).toHaveAttribute('data-phase','ready')
    await page.bringToFront()
    const samples:{kind:string;clickToPaintMs:number;peerObservedMs:number;appendMs:number;sessionMs:number;readRows:number}[]=[]
    let expectedCount=count
    for(let round=0;round<5;round++)for(const [kind,name] of [
      ['mark',round%2?'Mark review':'Mark mastered'],['answer','Submit answer'],['date','Record study day'],
    ]){
      const start=performance.now(),action=await click(page,name)
      expectedCount++
      expect(action.phase).toBe('ready')
      expect(action.count).toBe(expectedCount)
      await expect(state(peer)).toHaveAttribute('data-count',String(expectedCount),{timeout:15000})
      const peerObservedMs=performance.now()-start
      expect((await view(peer)).progress).toEqual((await view(page)).progress)
      expect(action.metrics.readRows).toBe(1)
      samples.push({kind,clickToPaintMs:action.elapsedMs,peerObservedMs,appendMs:action.metrics.appendMs,
        sessionMs:action.metrics.elapsedMs,readRows:action.metrics.readRows})
    }
    const reconstructed=await full(page)
    expect(reconstructed.count).toBe(count+15)
    expect((await view(page)).progress).toEqual(reconstructed.progress)
    expect((await view(peer)).progress).toEqual(reconstructed.progress)
    const median=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
    const medians=Object.fromEntries(['mark','answer','date'].map(kind=>{
      const rows=samples.filter(s=>s.kind===kind)
      return [kind,Object.fromEntries(['clickToPaintMs','peerObservedMs','appendMs','sessionMs','readRows'].map(metric=>
        [metric,median(rows.map(row=>row[metric as keyof typeof row] as number))]))]
    }))
    console.log('N1 IndexedDB lab UI scale: '+JSON.stringify({count,attempts:fixture.attemptCount,seedMs,coldMs,warmMs,
      samples,medians,finalRows:reconstructed.count,scope:'Disposable DOM lab UI; peer observation includes Playwright overhead; no production React latency claim.'}))
  }finally{await peer.close()}
})
