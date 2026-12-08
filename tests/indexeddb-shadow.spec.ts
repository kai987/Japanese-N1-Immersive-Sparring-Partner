import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import { SharedStorage,type StorageLike } from '../src/lib/sharedStorage.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'

const route='/__n1_idb_lab__/shadow.html'
const prefix='n1-record-journal-v1:n1-progress:'
type Source={projection:string|null;rows:{name:string;raw:string}[]}
type Plan={scope:string;source:Source;expectedRevision:number;expectedDigest:string|null}
type Head={scope:string;state:'shadow';revision:number;count:number;digest:string;projection:string|null;order:string[]}
type Inspection={head:Head|null;source:Source}
type Result={revision:number;count:number;added:number;changed:boolean;projectionChanged:boolean;orderChanged:boolean;status:string;authority:'legacy'}
async function install(context:BrowserContext){
  const [shadow,migration]=await Promise.all(['indexeddb-shadow-lab.mjs','indexeddb-migration-lab.mjs'].map(file=>readFile(new URL('../benchmarks/storage/'+file,import.meta.url),'utf8')))
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Legacy shadow coordination lab</title>'})
    if(path==='/__n1_idb_lab__/shadow.mjs')return request.fulfill({contentType:'text/javascript',body:shadow})
    if(path==='/__n1_idb_lab__/migration.mjs')return request.fulfill({contentType:'text/javascript',body:migration})
    return request.fulfill({status:404,body:'Not found'})
  })
}
function capture(page:Page):Promise<Source>{
  return page.evaluate(async()=>{const lab=await import(new URL('migration.mjs',location.href).href);return lab.captureStableLegacy()})
}
async function expectSameLiveSource(page:Page,frozen:Source){
  const observed=await capture(page)
  // Exact key/raw pairs are mandatory. Reordering is only accepted
  // through the production-order equivalence proof in the lab helper.
  expect(observed.projection).toBe(frozen.projection)
  expect([...observed.rows].sort((a,b)=>a.name.localeCompare(b.name))).toEqual([...frozen.rows].sort((a,b)=>a.name.localeCompare(b.name)))
  expect(await page.evaluate(async({observed,frozen})=>{
    const lab=await import(new URL('migration.mjs',location.href).href)
    return lab.sameLegacySource(observed,frozen)
  },{observed,frozen})).toBe(true)
}
function prepare(page:Page,scope:string):Promise<Plan>{
  return page.evaluate(async scope=>{
    const lab=await import(new URL('shadow.mjs',location.href).href),db=await lab.openShadowLab()
    try{return await db.prepare(scope)}finally{db.close()}
  },scope)
}
function commit(page:Page,plan:Plan,abortBeforeCommit=false):Promise<Result>{
  return page.evaluate(async({plan,abortBeforeCommit})=>{
    const lab=await import(new URL('shadow.mjs',location.href).href),db=await lab.openShadowLab()
    try{return await db.commit(plan,{abortBeforeCommit})}finally{db.close()}
  },{plan,abortBeforeCommit})
}
function inspect(page:Page,scope:string):Promise<Inspection>{
  return page.evaluate(async scope=>{
    const lab=await import(new URL('shadow.mjs',location.href).href),db=await lab.openShadowLab()
    try{return await db.inspect(scope)}finally{db.close()}
  },scope)
}
function audit(page:Page,scope:string):Promise<{revision:number;count:number;status:string;authority:string}>{
  return page.evaluate(async scope=>{
    const lab=await import(new URL('shadow.mjs',location.href).href),db=await lab.openShadowLab()
    try{return await db.audit(scope)}finally{db.close()}
  },scope)
}
const raw=(id:string,clock:number,word:string)=>JSON.stringify({version:1,id,clock,changes:[{path:['vocab',word],kind:'set',value:'mastered'}]})
function appendLegacy(page:Page,id:string,clock:number,word:string){
  return page.evaluate(({key,value})=>localStorage.setItem(key,value),{key:prefix+id,value:raw(id,clock,word)})
}
function reconstruct(source:Source){
  const values=new Map(source.rows.map(row=>[row.name,row.raw]))
  if(source.projection!==null)values.set('n1-progress',source.projection)
  const keys=[...values.keys()]
  const adapter:StorageLike={get length(){return keys.length},key(i){return keys[i]??null},getItem(k){return values.get(k)??null},setItem(){throw Error('read-only verification')}}
  const restored=new SharedStorage('n1-progress',initialProgress,decodeProgress,()=>adapter)
  assert.equal(restored.getSnapshot().failed,false)
  assert.equal(restored.getSnapshot().recovered,false)
  return restored.getSnapshot().value
}

test('IndexedDB shadow coordination: append-only catch-up, stale plans, rollback and recovery review',async({page,context})=>{
  test.setTimeout(90_000)
  await install(context)
  await page.goto(route)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const scope='lab-shadow',fixture=learningHistory(1000),legacy={...initialProgress,vocab:{'legacy-only':'review' as const}}
    await page.evaluate(({entries,legacy})=>{
      localStorage.setItem('n1-progress',JSON.stringify(legacy))
      for(const [key,value] of entries)localStorage.setItem(key,value)
      localStorage.setItem('unrelated-shadow-lab','preserve')
    },{entries:fixture.entries,legacy})
    const frozen=await capture(page)
    const first=await commit(page,await prepare(page,scope))
    expect(first).toMatchObject({revision:1,count:1000,added:1000,status:'mirrored-snapshot',authority:'legacy'})
    const original=await inspect(page,scope)
    expect(reconstruct(original.source)).toEqual(reconstruct(frozen))
    await expectSameLiveSource(page,original.source)
    const expected=structuredClone(fixture.expected)
    expected.vocab['legacy-only']='review'
    expect(reconstruct(original.source)).toEqual(expected)
    expect(await commit(page,await prepare(page,scope))).toMatchObject({revision:1,added:0,changed:false})
    const stale=await prepare(page,scope)
    // This old tab does not know about IndexedDB or a new writer protocol.
    await appendLegacy(peer,'old-tab-a',1001,'old-tab-a')
    await peer.evaluate(()=>{
      const value=JSON.parse(localStorage.getItem('n1-progress')!)
      value.vocab['projection-only']='review'
      localStorage.setItem('n1-progress',JSON.stringify(value))
    })
    expect((await audit(page,scope)).status).toBe('source-advanced')
    await assert.rejects(commit(page,stale),/Legacy source changed/)
    expect(await inspect(page,scope)).toEqual(original)
    const plans=await Promise.all([prepare(page,scope),prepare(peer,scope)])
    const competing=await Promise.allSettled([commit(page,plans[0]),commit(peer,plans[1])])
    const successes=competing.filter(item=>item.status==='fulfilled')
    expect(successes).toHaveLength(1)
    expect((successes[0] as PromiseFulfilledResult<Result>).value).toMatchObject({revision:2,count:1001,added:1,projectionChanged:true})
    const rejected=competing.find(item=>item.status==='rejected') as PromiseRejectedResult
    expect(String(rejected.reason)).toContain('Stale shadow plan')
    const accepted=await inspect(peer,scope)
    expected.vocab['old-tab-a']='mastered';expected.vocab['projection-only']='review'
    expect(reconstruct(accepted.source)).toEqual(expected)
    await expectSameLiveSource(page,accepted.source)
    // Late operation clock is kept unchanged. Full replay, not a partial
    // mutation applied blindly to the visible state, establishes parity.
    await appendLegacy(peer,'late-old-tab',2,'late-old-tab')
    await assert.rejects(commit(page,await prepare(page,scope),true),/Injected shadow abort/)
    expect(await inspect(page,scope)).toEqual(accepted)
    await page.reload()
    const retried=await commit(page,await prepare(page,scope))
    expect(retried).toMatchObject({revision:3,count:1002,added:1,authority:'legacy'})
    const complete=await inspect(page,scope)
    expected.vocab['late-old-tab']='mastered'
    expect(reconstruct(complete.source)).toEqual(expected)
    await expectSameLiveSource(page,complete.source)
    // Rewritten, deleted, aliased or malformed legacy rows block a new
    // checkpoint. The last verified shadow survives unchanged.
    const target=complete.source.rows.find(row=>row.name===prefix+'old-tab-a')!
    await peer.evaluate(({key,value})=>localStorage.setItem(key,value),{key:target.name,value:raw('old-tab-a',1001,'rewrite')})
    await assert.rejects(prepare(page,scope),/rewrite requires recovery/)
    expect(await inspect(page,scope)).toEqual(complete)
    await peer.evaluate(row=>localStorage.setItem(row.name,row.raw),target)
    await peer.evaluate(name=>localStorage.removeItem(name),target.name)
    await assert.rejects(prepare(page,scope),/deletion requires recovery/)
    await peer.evaluate(row=>localStorage.setItem(row.name,row.raw),target)
    await peer.evaluate(({key,value})=>localStorage.setItem(key,value),{key:prefix+'alias',value:target.raw})
    await assert.rejects(prepare(page,scope),/Conflicting or aliased/)
    await peer.evaluate(key=>localStorage.removeItem(key),prefix+'alias')
    await peer.evaluate(key=>localStorage.setItem(key,'{broken'),prefix+'malformed')
    await assert.rejects(prepare(page,scope),/Malformed legacy/)
    expect(await inspect(page,scope)).toEqual(complete)
    await peer.evaluate(key=>localStorage.removeItem(key),prefix+'malformed')
    const source=await capture(page)
    const reconciled=await commit(page,await prepare(page,scope))
    expect(reconciled.added).toBe(0)
    expect(reconstruct((await inspect(page,scope)).source)).toEqual(reconstruct(source))
    await expectSameLiveSource(page,(await inspect(page,scope)).source)
    expect(await page.evaluate(()=>localStorage.getItem('unrelated-shadow-lab'))).toBe('preserve')
    console.log('N1 shadow coordination: '+JSON.stringify({browser:context.browser()?.browserType().name(),seed:1000,final:1002,
      catchUpAppends:[1,1],stalePlanRejected:true,concurrentCAS:true,rollback:true,lateParity:true,sourceRewriteBlocked:true,
      sourceDeletionBlocked:true,aliasBlocked:true,malformedBlocked:true,sourceAuthority:'legacy'}))
  }finally{await peer.close()}
})

test('IndexedDB shadow coordination: cooperative lock serializes writers but cannot fence old pages',async({page,context})=>{
  test.setTimeout(90_000)
  await install(context)
  await page.goto(route)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const scope='lab-lock'
    await appendLegacy(page,'seed',1,'seed')
    await commit(page,await prepare(page,scope))
    const supported=await page.evaluate(()=>typeof navigator.locks?.request==='function')
    if(!supported){
      await assert.rejects(page.evaluate(async()=>{
        const lab=await import(new URL('shadow.mjs',location.href).href)
        await lab.withLegacyWriteLock(()=>{})
      }),/Web Locks unavailable/)
      console.log('N1 shadow lock: '+JSON.stringify({browser:context.browser()?.browserType().name(),supported:false,failedClosed:true}))
      return
    }
    await page.evaluate(async()=>{
      const lab=await import(new URL('shadow.mjs',location.href).href)
      const state=window as unknown as {entered:boolean;release:()=>void;holding:Promise<void>}
      state.entered=false
      state.holding=lab.withLegacyWriteLock(async()=>{
        state.entered=true
        await new Promise<void>(resolve=>{state.release=resolve})
      })
    })
    await expect.poll(()=>page.evaluate(()=>(window as unknown as {entered:boolean}).entered)).toBe(true)
    let cooperative
    try{
      const stale=await prepare(page,scope)
      await peer.evaluate(async({key,value})=>{
        const lab=await import(new URL('shadow.mjs',location.href).href)
        const state=window as unknown as {queued:boolean;entered:boolean;writing:Promise<void>}
        state.queued=true;state.entered=false
        state.writing=lab.withLegacyWriteLock(()=>{
          state.entered=true;localStorage.setItem(key,value)
        })
      },{key:prefix+'cooperative',value:raw('cooperative',3,'cooperative')})
      expect(await peer.evaluate(()=>(window as unknown as {queued:boolean;entered:boolean}).queued&&!(window as unknown as {entered:boolean}).entered)).toBe(true)
      // Real unmodified legacy code can still write, even while the
      // same-origin Web Lock is held by another context.
      await appendLegacy(peer,'unaware',2,'unaware')
      await assert.rejects(commit(page,stale),/Legacy source changed/)
      expect((await audit(page,scope)).status).toBe('source-advanced')
      expect(await peer.evaluate(()=>localStorage.getItem('n1-record-journal-v1:n1-progress:cooperative'))).toBeNull()
    }finally{
      await page.evaluate(()=>(window as unknown as {release:()=>void}).release())
      await page.evaluate(()=>(window as unknown as {holding:Promise<void>}).holding)
    }
    await peer.evaluate(()=>(window as unknown as {writing:Promise<void>}).writing)
    expect(await peer.evaluate(()=>(window as unknown as {entered:boolean}).entered)).toBe(true)
    cooperative=await page.evaluate(async scope=>{
      const lab=await import(new URL('shadow.mjs',location.href).href),db=await lab.openShadowLab()
      try{return await db.catchUpCooperatively(scope)}finally{db.close()}
    },scope)
    expect(cooperative).toMatchObject({count:3,added:2,authority:'legacy',status:'mirrored-snapshot'})
    expect(reconstruct((await inspect(page,scope)).source).vocab).toEqual({seed:'mastered',unaware:'mastered',cooperative:'mastered'})
    // There is no activation flag: a later legacy write must always be
    // discovered rather than treated as an impossible state.
    await appendLegacy(peer,'after-lock',4,'after-lock')
    expect((await audit(page,scope)).status).toBe('source-advanced')
    expect(await commit(page,await prepare(page,scope))).toMatchObject({added:1,count:4,authority:'legacy'})
    console.log('N1 shadow lock: '+JSON.stringify({browser:context.browser()?.browserType().name(),supported:true,
      cooperativeSerialized:true,unawareWriterNotFenced:true,staleCopyRejected:true,laterWriteCaught:true,activation:false}))
  }finally{await peer.close()}
})
