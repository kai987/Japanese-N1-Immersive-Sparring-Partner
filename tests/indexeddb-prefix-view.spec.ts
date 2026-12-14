import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import assert from 'node:assert/strict'
import { PrefixReader,type PrefixDelta,type PrefixToken } from '../benchmarks/storage/prefix-reader.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations,type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt,StoredProgress } from '../src/types.ts'

const root='/__n1_idb_lab__/',route=root+'prefix-view.html',scope='lab-prefix-ui'
const modulePath=root+'benchmarks/storage/indexeddb-prefix-transactions.mjs'
const html='<!doctype html><html lang="en"><meta charset="utf-8"><title>Disposable prefix learning UI</title><body>'+
  '<p id="prefix-status" data-phase="loading" role="status">Loading</p><main id="questions"></main>'+
  '<button id="retry" disabled>Retry answer</button><button id="refresh" disabled>Refresh answers</button><button id="recover" hidden disabled>Recover saved answer</button>'+
  '<p id="error" role="alert"></p><script type="module" src="'+root+'benchmarks/storage/indexeddb-prefix-view-ui.mjs"></script></body></html>'
const files=['benchmarks/storage/indexeddb-prefix-transactions.mjs','benchmarks/storage/indexeddb-prefix-view-session.mjs',
  'benchmarks/storage/indexeddb-prefix-view-ui.mjs','benchmarks/storage/indexeddb-prefix-outbox.mjs','benchmarks/storage/prefix-reader.ts','benchmarks/storage/prefix-direct-replay.ts',
  'benchmarks/storage/compact-prefix-checkpoint.ts','benchmarks/storage/incremental-checkpoint.ts',
  'src/lib/progress.ts','src/lib/storageMerge.ts']
async function install(context:BrowserContext){
  const modules=new Map(await Promise.all(files.map(async file=>{
    const source=await readFile(new URL('../'+file,import.meta.url),'utf8')
    return [root+file,file.endsWith('.ts')?stripTypeScriptTypes(source,{mode:'strip'}):source] as const
  })))
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:html})
    const body=modules.get(path)
    return body===undefined?request.fulfill({status:404,body:'Not found'}):request.fulfill({contentType:'text/javascript',body})
  })
}
type Pending={question:string;before:unknown;beforeMode:string;observedRevision:number;answer:ReadingAttempt&{id:string;clock:number}}
type Action={id:number;kind:string;phase?:string;mode?:string;revision?:number;count?:number;pending?:number;error?:string;paintObserved?:boolean;
  metrics?:{observedRevision:number;beforeMode:string;added:number;readRows:number;cleanupPending?:boolean}}
type ColdMetrics={readRows:number;readNodes:number;readPages:number;largestPageRecords:number;oversizedPages:number;maxValidationMs:number;transportAndAcceptMs:number;replayMs:number}
type LabWindow=Window&{prefixAction:Action|null;prefixSession:{
  summary:()=>{metrics:ColdMetrics};
  getState:()=>{progress:StoredProgress;phase:string;count:number;pending:number};
  refresh:()=>Promise<unknown>;submit:(view:unknown,answer:number)=>Promise<unknown>;
  pendingReceipt:()=>Pending|null;[key:string]:unknown
};oldButton?:HTMLButtonElement}
const status=(page:Page)=>page.locator('#prefix-status')
const card=(page:Page,q:string)=>page.locator('[data-question="'+q+'"]')
const historyCount=(page:Page,q:string)=>card(page,q).locator('[data-attempt-count]')
const state=(page:Page)=>page.evaluate(()=>(window as unknown as LabWindow).prefixSession.getState())
const pending=(page:Page)=>page.evaluate(()=>(window as unknown as LabWindow).prefixSession.pendingReceipt())
const previous=(page:Page)=>page.evaluate(()=>(window as unknown as LabWindow).prefixAction?.id??0)
async function actionAfter(page:Page,id:number){
  await expect.poll(()=>previous(page)).toBeGreaterThan(id)
  return page.evaluate(()=>(window as unknown as LabWindow).prefixAction!)
}
async function click(page:Page,name:string){
  await page.bringToFront()
  const id=await previous(page)
  await page.getByRole('button',{name,exact:true}).click()
  return actionAfter(page,id)
}
async function fault(page:Page,name:'failNextAppend'|'loseNextAcknowledgement'|'failNextRead'|'failNextStage'|'failNextCleanup'){
  await page.evaluate(name=>{
    const session=(window as unknown as LabWindow).prefixSession
    ;(session[name] as ()=>void)()
  },name)
}
async function read(page:Page):Promise<PrefixDelta>{
  return page.evaluate(async({scope,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.readSince(scope,0)}finally{db.close()}
  },{scope,modulePath})
}
async function canonical(page:Page){
  const delta=await read(page),reader=new PrefixReader(scope)
  reader.accept(delta)
  const rows=delta.rows.map(row=>reader.expand(row))
  const result=decodeProgress(applyStorageMutations(initialProgress,rows))
  assert.equal(result.recovered,false)
  assert.deepEqual(reader.replayDirect(initialProgress).progress,result.value)
  return {delta,rows,progress:result.value}
}
const before=(row:StorageMutation)=>row.changes[1].before
const ready=async(page:Page)=>expect(status(page)).toHaveAttribute('data-phase','ready')
test('IndexedDB prefix view UI: exact rendered revision across stale tabs, queued refresh and verified tokens',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route+'?auto=0');await ready(page)
  const peer=await context.newPage()
  try{
    await peer.goto(route+'?auto=0');await ready(peer)
    expect((await click(page,'q1 answer 2')).metrics?.observedRevision).toBe(0)
    await expect(historyCount(page,'q1')).toHaveText('1')
    await expect(historyCount(peer,'q1')).toHaveText('0')
    // Refresh is queued FIRST, but the answer is clicked synchronously
    // against the old DOM. The queued write must keep revision zero.
    await peer.bringToFront()
    const id=await previous(peer)
    await peer.evaluate(()=>{
      const w=window as unknown as LabWindow
      void w.prefixSession.refresh()
      ;(Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='q1 answer 2') as HTMLButtonElement).click()
    })
    const stale=await actionAfter(peer,id)
    expect(stale.phase).toBe('ready')
    expect(stale.metrics?.observedRevision).toBe(0)
    await expect(historyCount(peer,'q1')).toHaveText('2')
    let result=await canonical(peer)
    expect(result.delta.rows).toHaveLength(2)
    expect(result.delta.rows.map(r=>r.beforeRef)).toEqual([0,0])
    expect(new Set(result.delta.rows.map(r=>r.afterRef)).size).toBe(1)
    expect(result.progress.readingAttempts.q1).toHaveLength(2)
    // A detached handler must not authorize a new edit after its render
    // identity was superseded. Dispatch deliberately despite disabled DOM.
    await page.evaluate(()=>{
      ;(window as unknown as LabWindow).oldButton=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='q1 answer 1')
    })
    await click(page,'Refresh answers')
    await expect(card(page,'q1')).toHaveAttribute('data-before-mode','explicit')
    const old=await previous(page)
    await page.evaluate(()=>(window as unknown as LabWindow).oldButton!.dispatchEvent(new MouseEvent('click')))
    expect((await actionAfter(page,old)).error).toContain('Invalid or stale')
    expect((await read(page)).count).toBe(2)
    await expect(historyCount(page,'q1')).toHaveText('2')
    // A shared extension is not the merged sequence: recapture the exact
    // two displayed attempts before submitting a third.
    const third=await click(page,'q1 answer 3')
    expect(third.metrics?.beforeMode).toBe('explicit')
    result=await canonical(page)
    expect(before(result.rows.find(r=>r.changes[0].value===3)!)).toEqual(result.progress.readingAttempts.q1.slice(0,2))
    await expect(card(page,'q1')).toHaveAttribute('data-before-mode','verified-token')
    const fourth=await click(page,'q1 answer 0')
    expect(fourth.metrics?.beforeMode).toBe('verified-token')
    await click(page,'q2 answer 1')
    result=await canonical(page)
    expect(result.progress.readingAttempts.q1).toHaveLength(4)
    expect(result.progress.readingAttempts.q2).toHaveLength(1)
    expect(before(result.rows.find(r=>r.changes[0].path[1]==='q2')!)).toEqual([])
    expect((await state(page)).progress).toEqual(result.progress)
    await page.reload();await ready(page)
    expect((await state(page)).progress).toEqual(result.progress)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 prefix view identity: '+JSON.stringify({browser:context.browser()?.browserType().name(),
      staleRevisionPreserved:true,detachedHandlerRejected:true,mergedViewRecaptured:true,verifiedToken:true,
      questionIsolation:true,reopened:true,rows:result.delta.count,legacyUntouched:true}))
  }finally{await peer.close()}
})
test('IndexedDB prefix view UI: offline abort, exact retry, lost acknowledgement and committed read failure',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route+'?auto=0');await ready(page)
  const peer=await context.newPage()
  try{
    await peer.goto(route);await ready(peer)
    await click(page,'q1 answer 0')
    await expect(historyCount(peer,'q1')).toHaveText('1')
    await context.setOffline(true)
    try{
      await fault(page,'failNextAppend')
      expect((await click(page,'q1 answer 1')).phase).toBe('write-failed')
      const original=await pending(page);expect(original).not.toBeNull()
      expect((await read(page)).count).toBe(1)
      await expect(historyCount(page,'q1')).toHaveText('1')
      await click(peer,'q1 answer 2')
      expect((await read(page)).count).toBe(2)
      expect(await pending(page)).toEqual(original)
      const retried=await click(page,'Retry answer')
      expect(retried.phase).toBe('ready')
      expect(retried.metrics?.observedRevision).toBe(1)
      const committed=await canonical(page),row=committed.rows.find(row=>row.id===original!.answer.id)!
      expect(row.clock).toBe(original!.answer.clock)
      expect(before(row)).toEqual([{answer:0,at:'2026-12-08T00:00:00.000Z'}])
      expect(committed.delta.count).toBe(3)
      expect(await pending(page)).toBeNull()
      await expect(historyCount(peer,'q1')).toHaveText('3')
      await fault(page,'loseNextAcknowledgement')
      expect((await click(page,'q1 answer 3')).phase).toBe('write-failed')
      const lost=await pending(page);expect(lost).not.toBeNull()
      expect((await read(page)).count).toBe(4)
      const recovered=await click(page,'Retry answer')
      expect(recovered.phase).toBe('ready')
      expect(recovered.metrics?.added).toBe(0)
      expect((await read(page)).rows.filter(row=>row.id===lost!.answer.id)).toHaveLength(1)
      expect(await pending(page)).toBeNull()
      await fault(page,'failNextRead')
      expect((await click(page,'q2 answer 2')).phase).toBe('read-failed')
      expect((await read(page)).count).toBe(5)
      await expect(page.getByRole('button',{name:'Retry answer'})).toBeDisabled()
      expect(await pending(page)).toBeNull()
      expect((await click(page,'Refresh answers')).phase).toBe('ready')
      const result=await canonical(page)
      expect(result.delta.count).toBe(5)
      expect((await state(page)).progress).toEqual(result.progress)
      await expect(historyCount(peer,'q2')).toHaveText('1')
    }finally{await context.setOffline(false)}
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 prefix view recovery: '+JSON.stringify({browser:context.browser()?.browserType().name(),
      offlineAbort:true,peerWriteDuringPending:true,exactRetry:true,lostAckDeduplicated:true,
      acknowledgedReadFailureNotRetried:true,legacyUntouched:true}))
  }finally{await peer.close()}
})


type Head={scope:string;revision:number;count:number;nodeCount:number}
type WindowPage={scope:string;through:number;nodes:PrefixDelta['nodes'];rows:PrefixDelta['rows'];oversized:boolean}
type Answer=ReadingAttempt&{id:string;clock:number}
async function seedPrefix(page:Page,count:number,batch:number):Promise<PrefixToken>{
  const answers=Array.from({length:count},(_,i)=>({id:'seed-'+i,clock:i+1,answer:i%4,
    at:new Date(Date.UTC(2026,11,7)+1000*i).toISOString()}))
  return page.evaluate(async({scope,modulePath,answers,batch})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{
      let view:any=[]
      for(let i=0;i<answers.length;i+=batch)view=(await db.appendSequence(scope,'q1',view,answers.slice(i,i+batch))).view
      return view
    }finally{db.close()}
  },{scope,modulePath,answers,batch})
}
function pin(page:Page):Promise<Head>{
  return page.evaluate(async({scope,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.readHead(scope)}finally{db.close()}
  },{scope,modulePath})
}
function windowRead(page:Page,pinned:Head,since:number,budget:number):Promise<WindowPage>{
  return page.evaluate(async({pinned,since,budget,modulePath})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return await db.readWindow(pinned.scope,since,pinned,budget)}finally{db.close()}
  },{pinned,since,budget,modulePath})
}
function appendPeer(page:Page,view:PrefixToken,answer:Answer):Promise<PrefixToken>{
  return page.evaluate(async({scope,modulePath,view,answer})=>{
    const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab()
    try{return (await db.appendSequence(scope,'q1',view,[answer])).view}finally{db.close()}
  },{scope,modulePath,view,answer})
}
test('IndexedDB prefix view UI: pinned windows, intervening peer commit and persisted page lifecycle',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route+'?auto=0');await ready(page)
  const seeded=await seedPrefix(page,80,10),pinned=await pin(page),original=await read(page)
  const peer=await context.newPage()
  try{
    await peer.goto(route+'?auto=0');await ready(peer)
    const staged=new PrefixReader(scope)
    let windows=0
    const accept=(part:WindowPage)=>{
      const previous=staged.stats()
      expect(part.through).toBeGreaterThan(previous.revision)
      expect(part.rows.length+part.nodes.length).toBeLessThanOrEqual(24)
      expect(part.oversized).toBe(false)
      staged.accept({scope,revision:part.through,count:previous.count+part.rows.length,
        nodeCount:previous.nodeCount+part.nodes.length,nodes:part.nodes,rows:part.rows})
      windows++
    }
    accept(await windowRead(page,pinned,0,24))
    const newer=await appendPeer(peer,seeded,{id:'peer-after-pin',clock:81,answer:2,at:'2026-12-07T01:00:00Z'})
    while(staged.stats().revision<pinned.revision)accept(await windowRead(page,pinned,staged.stats().revision,24))
    expect(windows).toBeGreaterThan(1)
    expect(staged.stats()).toEqual({revision:pinned.revision,count:pinned.count,nodeCount:pinned.nodeCount})
    const reference=new PrefixReader(scope);reference.accept(original)
    expect(staged.replayDirect(initialProgress).progress).toEqual(reference.replayDirect(initialProgress).progress)
    expect((await read(page)).count).toBe(81)
    const actual=await pin(page)
    await assert.rejects(windowRead(page,{...actual,count:actual.count+1},0,24),/Pinned prefix head/)
    await assert.rejects(windowRead(page,pinned,pinned.revision,24),/Invalid prefix read window/)
    // A single transaction can contain a long explicitly observed branch.
    // It must not be truncated or split across revision windows.
    const oversized=await page.evaluate(async({modulePath})=>{
      const lab=await import(new URL(modulePath,location.href).href),db=await lab.openPrefixLab(),scope='lab-oversized'
      try{
        const before=Array.from({length:40},()=>({answer:1,at:null}))
        await db.appendSequence(scope,'q',before,[{id:'one',clock:1,answer:2,at:null}])
        const head=await db.readHead(scope)
        return await db.readWindow(scope,0,head,24)
      }finally{db.close()}
    },{modulePath})
    expect(oversized.oversized).toBe(true)
    expect(oversized.nodes.length).toBe(41)
    expect(oversized.rows.length).toBe(1)
    await page.reload();await ready(page)
    await expect(historyCount(page,'q1')).toHaveText('81')
    await expect(card(page,'q1')).toHaveAttribute('data-before-mode','verified-token')
    // Synthetic lifecycle signals exercise the persisted-page handlers.
    // This is not a claim that real Safari admitted the page to BFCache.
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})))
    await appendPeer(peer,newer,{id:'peer-during-freeze',clock:82,answer:3,at:'2026-12-07T02:00:00Z'})
    await expect(historyCount(page,'q1')).toHaveText('81')
    const id=await previous(page)
    await page.bringToFront()
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))
    expect((await actionAfter(page,id)).kind).toBe('resume')
    await expect(historyCount(page,'q1')).toHaveText('82')
    expect((await click(page,'q1 answer 2')).metrics?.beforeMode).toBe('verified-token')
    expect((await read(page)).count).toBe(83)
    expect((await state(page)).progress).toEqual((await canonical(page)).progress)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 prefix low-device functional: '+JSON.stringify({browser:context.browser()?.browserType().name(),
      windows,pinnedRows:80,interveningPeerCommit:true,oversizedRevisionPreserved:true,
      coldReceiptVerified:true,syntheticPersistedLifecycle:true,legacyUntouched:true}))
  }finally{await peer.close()}
})

// Observational only: 4x CPU-throttled Chromium and actual WebKit
// engine. No claims about real-device Safari latency or memory.
test('IndexedDB prefix view UI scale: paged cold reopen and first verified token',async({page,context,browserName})=>{
  test.skip(browserName==='firefox','Large observational test uses Chromium and WebKit')
  test.setTimeout(180000)
  await install(context);await page.goto(route+'?auto=0');await ready(page)
  const count=browserName==='webkit'?5000:10000
  await seedPrefix(page,count,500)
  const cdp=browserName==='chromium'?await context.newCDPSession(page):null
  try{
    if(cdp)await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    const coldStart=performance.now()
    await page.reload()
    // Replaying 10,000 rows under 4x CPU throttling is a measured cold start,
    // not an ordinary navigation. Keep the timer running through readiness.
    await expect(status(page)).toHaveAttribute('data-phase','ready',{timeout:60_000})
    const coldMs=performance.now()-coldStart
    const coldMetrics=await page.evaluate(()=>(window as unknown as LabWindow).prefixSession.summary().metrics)
    expect(coldMetrics.readRows).toBe(count)
    expect(coldMetrics.readNodes).toBe(count)
    expect(coldMetrics.readPages).toBeGreaterThan(1)
    expect(coldMetrics.largestPageRecords).toBeLessThanOrEqual(2048)
    expect(coldMetrics.oversizedPages).toBe(0)
    await expect(historyCount(page,'q1')).toHaveText(String(count))
    await expect(card(page,'q1')).toHaveAttribute('data-before-mode','verified-token')
    const samples=[]
    for(let i=0;i<6;i++){
      const action=await click(page,'q1 answer 2')
      expect(action.phase).toBe('ready')
      expect(action.metrics?.beforeMode).toBe('verified-token')
      expect(action.metrics?.readRows).toBe(1)
      expect(action.metrics?.observedRevision).toBe(count/500+i)
      expect(action.mode).toBe('tail')
      await expect(historyCount(page,'q1')).toHaveText(String(count+1+i))
      samples.push(action)
    }
    const all=await read(page),reader=new PrefixReader(scope);reader.accept(all)
    const expected=[...Array.from({length:count},(_,i)=>({answer:i%4,at:new Date(Date.UTC(2026,11,7)+1000*i).toISOString()})),
      ...Array.from({length:6},()=>({answer:2,at:'2026-12-08T00:00:00.000Z'}))]
    expect(reader.replayDirect(initialProgress).progress.readingAttempts.q1).toEqual(expected)
    expect((await state(page)).progress.readingAttempts.q1).toEqual(expected)
    expect(all.count).toBe(count+6);expect(all.nodeCount).toBe(count+6)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 prefix low-device scale: '+JSON.stringify({browserName,cpuThrottling:cdp?4:null,count,coldMs,coldMetrics,samples,
      scope:'Disposable DOM, actual IDB transactions; Chromium CPU emulation or hosted WebKit, not physical low-end device or actual Safari app. Paint observation may time out. No timing threshold.'}))
  }finally{
    if(cdp){await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});await cdp.detach()}
  }
})


const durableRoute=route+'?auto=0&durable=1'
const recoverName='Recover saved answer (1)'
const outboxList=(page:Page)=>page.evaluate(async({root,scope})=>{
  const module=await import(root+'benchmarks/storage/indexeddb-prefix-outbox.mjs')
  const db=await module.openPrefixOutbox()
  try{return await db.list(scope)}finally{db.close()}
},{root,scope})
test('IndexedDB prefix view UI: durable intent survives tab closure before append and after lost acknowledgement',async({page,context})=>{
  test.setTimeout(120000)
  await install(context)
  await page.goto(durableRoute);await ready(page)
  await click(page,'q1 answer 0')
  await fault(page,'failNextStage')
  expect((await click(page,'q1 answer 1')).phase).toBe('write-failed')
  await expect(status(page)).toHaveAttribute('data-durability','memory')
  expect(await outboxList(page)).toEqual([])
  expect((await read(page)).count).toBe(1)
  const original=await pending(page);assert.ok(original)
  // Retry the same in-memory operation; the outbox now commits, but the
  // journal append aborts. Only this staged boundary is restart-recoverable.
  await fault(page,'failNextAppend')
  expect((await click(page,'Retry answer')).phase).toBe('write-failed')
  expect(await pending(page)).toEqual(original)
  await expect(status(page)).toHaveAttribute('data-durability','staged')
  expect((await outboxList(page)).map((item:{id:string})=>item.id)).toEqual([original.answer.id])
  expect((await read(page)).count).toBe(1)
  const peer=await context.newPage()
  try{
    await peer.goto(durableRoute);await ready(peer)
    await click(peer,'q1 answer 2')
    expect((await read(peer)).count).toBe(2)
    // Close without executing unload handlers, then reopen the same origin.
    await page.close({runBeforeUnload:false})
    const reopened=await context.newPage()
    try{
      await reopened.goto(durableRoute);await ready(reopened)
      await expect(status(reopened)).toHaveAttribute('data-recoverable','1')
      await expect(historyCount(reopened,'q1')).toHaveText('2')
      await reopened.getByRole('button',{name:recoverName,exact:true}).waitFor()
      const recovered=await click(reopened,recoverName)
      expect(recovered.phase).toBe('ready')
      expect(recovered.metrics?.observedRevision).toBe(1)
      let result=await canonical(reopened)
      const row=result.rows.find(r=>r.id===original.answer.id)!
      expect(row.clock).toBe(original.answer.clock)
      expect(before(row)).toEqual([{answer:0,at:'2026-12-08T00:00:00.000Z'}])
      expect(result.delta.count).toBe(3)
      expect(await outboxList(reopened)).toEqual([])
      await fault(reopened,'loseNextAcknowledgement')
      expect((await click(reopened,'q1 answer 3')).phase).toBe('write-failed')
      const lost=await pending(reopened);assert.ok(lost)
      expect((await read(reopened)).count).toBe(4)
      expect((await outboxList(reopened)).map((item:{id:string})=>item.id)).toEqual([lost.answer.id])
      await reopened.close({runBeforeUnload:false})
      const again=await context.newPage()
      try{
        await again.goto(durableRoute);await ready(again)
        await expect(historyCount(again,'q1')).toHaveText('4')
        const recoveredAck=await click(again,recoverName)
        expect(recoveredAck.metrics?.added).toBe(0)
        expect((await read(again)).count).toBe(4)
        expect((await read(again)).rows.filter(r=>r.id===lost.answer.id)).toHaveLength(1)
        await fault(again,'failNextCleanup')
        const cleanup=await click(again,'q2 answer 1')
        expect(cleanup.phase).toBe('ready')
        expect(cleanup.metrics?.cleanupPending).toBe(true)
        expect(await pending(again)).toBeNull()
        await expect(historyCount(again,'q2')).toHaveText('1')
        await expect(status(again)).toHaveAttribute('data-recoverable','1')
        const cleaned=await click(again,recoverName)
        expect(cleaned.metrics?.added).toBe(0)
        expect(await outboxList(again)).toEqual([])
        result=await canonical(again)
        expect(result.delta.count).toBe(5)
        expect((await state(again)).progress).toEqual(result.progress)
        expect(await again.evaluate(()=>localStorage.length)).toBe(0)
      }finally{await again.close()}
    }finally{if(!reopened.isClosed())await reopened.close()}
  }finally{await peer.close()}
  console.log('N1 durable outbox restart: '+JSON.stringify({browser:context.browser()?.browserType().name(),
    stageAbort:true,appendAbort:true,exactObservedView:true,closeWithoutUnload:true,lostAckDeduplicated:true,
    cleanupAbortRetained:true,legacyUntouched:true}))
})


type DurableIntent={question:string;before:ReadingAttempt[];beforeMode:'explicit';observedRevision:number;answer:Answer}
const outboxPath=root+'benchmarks/storage/indexeddb-prefix-outbox.mjs'
const makeIntent=(id:string,clock=1):DurableIntent=>({question:'q1',before:[],beforeMode:'explicit',
  observedRevision:0,answer:{id,clock,answer:1,at:null}})
const stageIntent=(page:Page,scope:string,input:DurableIntent)=>page.evaluate(async({outboxPath,scope,input})=>{
  const module=await import(outboxPath),db=await module.openPrefixOutbox()
  try{return await db.stage(scope,input)}finally{db.close()}
},{outboxPath,scope,input})
const deliverIntent=(page:Page,scope:string,id:string)=>page.evaluate(async({outboxPath,scope,id})=>{
  const module=await import(outboxPath),db=await module.openPrefixOutbox()
  try{return await db.deliver(scope,id)}finally{db.close()}
},{outboxPath,scope,id})
test('IndexedDB prefix view UI: durable outbox concurrent delivery, capacity and corrupted evidence',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(durableRoute);await ready(page)
  const item=makeIntent('shared')
  expect(await stageIntent(page,scope,item)).toMatchObject({alreadyStaged:false})
  expect(await stageIntent(page,scope,item)).toMatchObject({alreadyStaged:true})
  await assert.rejects(stageIntent(page,scope,{...item,answer:{...item.answer,answer:3}}),/Conflicting durable operation ID/)
  const peer=await context.newPage()
  try{
    await peer.goto(durableRoute);await ready(peer)
    const results=await Promise.all([deliverIntent(page,scope,'shared'),deliverIntent(peer,scope,'shared')])
    expect(results.filter(r=>r.status==='committed').length).toBeGreaterThanOrEqual(1)
    expect(results.every(r=>['committed','missing'].includes(r.status))).toBe(true)
    expect((await read(page)).rows.map(row=>row.id)).toEqual(['shared'])
    expect(await outboxList(page)).toEqual([])
    const behind={...makeIntent('behind'),observedRevision:3}
    await stageIntent(page,scope,behind)
    await assert.rejects(deliverIntent(page,scope,'behind'),/source revision is no longer available/)
    expect((await read(page)).count).toBe(1)
    expect((await outboxList(page)).map((r:{id:string})=>r.id)).toEqual(['behind'])
    for(let i=0;i<7;i++)await stageIntent(page,scope,makeIntent('capacity-'+i,i+2))
    await assert.rejects(stageIntent(page,scope,makeIntent('over')),/capacity exceeded/)
    expect((await outboxList(page))).toHaveLength(8)
    // Corrupted payload remains on disk and cannot authorize delivery.
    await page.evaluate(async scope=>{
      const db=await new Promise<IDBDatabase>((resolve,reject)=>{
        const request=indexedDB.open('n1-prefix-outbox-lab-v1',1)
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
      })
      try{
        await new Promise<void>((resolve,reject)=>{
          const tx=db.transaction('pending','readwrite'),store=tx.objectStore('pending')
          const request=store.get([scope,'capacity-0'])
          request.onsuccess=()=>store.put({...request.result,raw:request.result.raw+' '})
          tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
        })
      }finally{db.close()}
    },scope)
    await assert.rejects(deliverIntent(page,scope,'capacity-0'),/checksum or identity mismatch/)
    await assert.rejects(outboxList(page),/checksum or identity mismatch/)
    expect((await read(page)).count).toBe(1)
    const preserved=await page.evaluate(async scope=>{
      const db=await new Promise<IDBDatabase>((resolve,reject)=>{
        const request=indexedDB.open('n1-prefix-outbox-lab-v1',1)
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
      })
      try{return await new Promise<boolean>((resolve,reject)=>{
        const request=db.transaction('pending').objectStore('pending').get([scope,'capacity-0'])
        request.onsuccess=()=>resolve(!!request.result?.raw.endsWith(' '))
        request.onerror=()=>reject(request.error)
      })}finally{db.close()}
    },scope)
    expect(preserved).toBe(true)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
  }finally{await peer.close()}
})
