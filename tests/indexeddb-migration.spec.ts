import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'
const route='/__n1_idb_lab__/migration.html'
const prefix='n1-record-journal-v1:n1-progress:'
type Frozen={projection:string|null;rows:{name:string;raw:string}[]}
type Manifest={scope:string;digest:string;count:number;projection:string|null;next:number;state:'copying'|'verified'}
type Inspection={manifest:Manifest|null;rows:{scope:string;index:number;name:string;raw:string}[]}
async function install(context:BrowserContext) {
  const source=await readFile(new URL('../benchmarks/storage/indexeddb-migration-lab.mjs',import.meta.url),'utf8')
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Migration staging lab</title>'})
    if(path==='/__n1_idb_lab__/migration.mjs')return request.fulfill({contentType:'text/javascript',body:source})
    return request.fulfill({status:404,body:'Not found'})
  })
}
function capture(page:Page):Promise<Frozen>{
  return page.evaluate(async()=>{
    const lab=await import(new URL('migration.mjs',location.href).href)
    return lab.captureStableLegacy()
  })
}
function stage(page:Page,scope:string,action:'start'|'copyNext'|'verify',frozen:Frozen,abort=false):Promise<Manifest>{
  return page.evaluate(async({scope,action,frozen,abort})=>{
    const lab=await import(new URL('migration.mjs',location.href).href)
    const db=await lab.openMigrationLab()
    try{return action==='copyNext'?await db.copyNext(scope,frozen,200,{abortBeforeCommit:abort}):await db[action](scope,frozen)}
    finally{db.close()}
  },{scope,action,frozen,abort})
}
function inspect(page:Page,scope:string):Promise<Inspection>{
  return page.evaluate(async scope=>{
    const lab=await import(new URL('migration.mjs',location.href).href)
    const db=await lab.openMigrationLab()
    try{return await db.inspect(scope)}finally{db.close()}
  },scope)
}
test('IndexedDB migration staging: interruption, exact restart, changed source and complete state parity',async({page,context})=>{
  test.setTimeout(90_000)
  await install(context)
  await page.goto(route)
  const fixture=learningHistory(1000)
  const legacy={...initialProgress,vocab:{'legacy-only':'review' as const}}
  await page.evaluate(({entries,legacy})=>{
    localStorage.setItem('n1-progress',JSON.stringify(legacy))
    for(const [name,raw] of entries)localStorage.setItem(name,raw)
    localStorage.setItem('unrelated-lab-key','keep')
  },{entries:fixture.entries,legacy})
  const frozen=await capture(page),scope='lab-staging'
  expect(frozen.rows).toHaveLength(1000)
  const started=await stage(page,scope,'start',frozen)
  expect(started).toMatchObject({next:0,count:1000,state:'copying'})
  expect((await stage(page,scope,'copyNext',frozen)).next).toBe(200)
  await assert.rejects(stage(page,scope,'copyNext',frozen,true),/Injected migration abort/)
  const aborted=await inspect(page,scope)
  expect(aborted.manifest?.next).toBe(200)
  expect(aborted.rows).toHaveLength(200)
  expect(await capture(page)).toEqual(frozen)
  await page.reload()
  const reopened=await capture(page)
  // Distinguish actual data changes from browser-dependent key enumeration.
  expect(reopened.projection).toBe(frozen.projection)
  expect([...reopened.rows].sort((a,b)=>a.name.localeCompare(b.name))).toEqual([...frozen.rows].sort((a,b)=>a.name.localeCompare(b.name)))
  expect((await stage(page,scope,'start',frozen)).next).toBe(200)
  await assert.rejects(stage(page,scope,'verify',frozen),/Staging incomplete/)
  // Two tabs copying the same frozen snapshot serialize on the manifest.
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const copies=await Promise.all([stage(page,scope,'copyNext',frozen),stage(peer,scope,'copyNext',frozen)])
    expect(copies.map(x=>x.next).sort((a,b)=>a-b)).toEqual([400,600])
    expect((await stage(page,scope,'copyNext',frozen)).next).toBe(800)
    expect((await stage(peer,scope,'copyNext',frozen)).next).toBe(1000)
    // An old tab appends a new operation; stale staging must not be verified.
    await peer.evaluate(prefix=>localStorage.setItem(prefix+'remote',JSON.stringify({version:1,id:'remote',clock:1001,
      changes:[{path:['vocab','remote-new'],kind:'set',value:'mastered'}]})),prefix)
    await assert.rejects(stage(page,scope,'verify',frozen),/Legacy source changed/)
    expect((await inspect(page,scope)).manifest?.state).toBe('copying')
    const changed=await capture(page)
    await assert.rejects(stage(page,scope,'start',changed),/mismatch/)
    expect(changed.rows).toHaveLength(1001)
    const resumed='lab-new-snapshot'
    await stage(page,resumed,'start',changed)
    while((await stage(page,resumed,'copyNext',changed)).next<changed.rows.length){}
    expect((await stage(page,resumed,'verify',changed)).state).toBe('verified')
    const complete=await inspect(peer,resumed)
    expect(complete.rows.map(({name,raw})=>({name,raw}))).toEqual(changed.rows)
    expect(complete.manifest?.projection).toBe(changed.projection)
    // Replay exact returned bytes and the original legacy projection through
    // real SharedStorage, not a newly invented migration merge rule.
    const values=new Map(complete.rows.map(row=>[row.name,row.raw]))
    if(complete.manifest?.projection!=null)values.set('n1-progress',complete.manifest.projection)
    const keys=[...values.keys()]
    const adapter:StorageLike={get length(){return keys.length},key(i){return keys[i]??null},getItem(k){return values.get(k)??null},setItem(){throw Error('read-only verification')}}
    const restored=new SharedStorage('n1-progress',initialProgress,decodeProgress,()=>adapter)
    expect(restored.getSnapshot().failed).toBe(false)
    const expected=structuredClone(fixture.expected)
    expected.vocab['legacy-only']='review';expected.vocab['remote-new']='mastered'
    expect(restored.getSnapshot().value).toEqual(expected)
    const observed=await capture(page)
    expect(observed.projection).toBe(changed.projection)
    expect([...observed.rows].sort((a,b)=>a.name.localeCompare(b.name))).toEqual([...changed.rows].sort((a,b)=>a.name.localeCompare(b.name)))
    expect(await page.evaluate(()=>localStorage.getItem('unrelated-lab-key'))).toBe('keep')
    console.log('N1 migration staging: '+JSON.stringify({browser:context.browser()?.browserType().name(),rows:changed.rows.length,abortedPrefix:200,
      concurrentCopy:true,changedSourceRejected:true,exactBytes:true,legacyProjectionPreserved:true,sourceUntouched:true}))
  }finally{await peer.close()}
})
test('IndexedDB migration staging: malformed and duplicate legacy bytes retained, tampered stage rejected',async({page,context})=>{
  await install(context)
  await page.goto(route)
  await page.evaluate(prefix=>{
    localStorage.setItem('n1-progress','{broken legacy projection')
    localStorage.setItem(prefix+'malformed','{broken')
    const duplicate={version:1,id:'duplicate',clock:1,changes:[{path:['vocab','x'],kind:'set',value:'review'}]}
    localStorage.setItem(prefix+'one',JSON.stringify(duplicate))
    duplicate.changes[0].value='mastered'
    localStorage.setItem(prefix+'two',JSON.stringify(duplicate))
  },prefix)
  const frozen=await capture(page),scope='lab-byte-evidence'
  await stage(page,scope,'start',frozen)
  await stage(page,scope,'copyNext',frozen)
  // This marker certifies copying bytes, not semantic validity for activation.
  expect((await stage(page,scope,'verify',frozen)).state).toBe('verified')
  expect((await inspect(page,scope)).rows.map(({name,raw})=>({name,raw}))).toEqual(frozen.rows)
  const corrupted='lab-tampered'
  await stage(page,corrupted,'start',frozen)
  await stage(page,corrupted,'copyNext',frozen)
  await page.evaluate(async scope=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open('n1-indexeddb-migration-lab-v1',1)
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
    })
    try{
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('rows','readwrite')
        const store=tx.objectStore('rows'),get=store.get([scope,0])
        get.onsuccess=()=>store.put({...get.result,raw:'tampered'})
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
      })
    }finally{db.close()}
  },corrupted)
  await assert.rejects(stage(page,corrupted,'verify',frozen),/Staged bytes differ/)
  expect((await inspect(page,corrupted)).manifest?.state).toBe('copying')
  expect(await capture(page)).toEqual(frozen)
})


test('IndexedDB migration staging: harmless canonical reordering is distinct from byte changes and ambiguous evidence',async({page,context})=>{
  await install(context)
  await page.goto(route)
  const result=await page.evaluate(async prefix=>{
    const lab=await import(new URL('migration.mjs',location.href).href)
    const row=(id:string,clock:number,value='review')=>({name:prefix+id,raw:JSON.stringify({version:1,id,clock,changes:[{kind:'set',path:['vocab','x'],value}]})})
    const a=row('a',1),b=row('b',2)
    const snapshot=(rows:typeof a[])=>({projection:'{}',rows})
    const good=snapshot([a,b])
    const reverse=(source:ReturnType<typeof snapshot>)=>({...source,rows:[...source.rows].reverse()})
    const tied=snapshot([a,row('c',1)])
    const ambiguous=snapshot([row('é',1),row('e\u0301',1)])
    const duplicate=snapshot([a,{...a,name:prefix+'alias'}])
    const malformed=snapshot([a,{name:prefix+'broken',raw:'{broken'}])
    const invalidChange=snapshot([a,{name:prefix+'bad',raw:JSON.stringify({version:1,id:'bad',clock:3,changes:[{kind:'attempts',path:['vocab','x'],before:[],add:[]}]})}])
    return {uniqueReorder:lab.sameLegacySource(good,reverse(good)),
      changed:lab.sameLegacySource(good,snapshot([row('b',2,'mastered'),a])),
      tiedReorder:lab.sameLegacySource(tied,reverse(tied)),
      ambiguousReorder:lab.sameLegacySource(ambiguous,reverse(ambiguous)),
      duplicateReorder:lab.sameLegacySource(duplicate,reverse(duplicate)),
      malformedReorder:lab.sameLegacySource(malformed,reverse(malformed)),
      invalidChangeReorder:lab.sameLegacySource(invalidChange,reverse(invalidChange)),
      exactEvidence:lab.sameLegacySource(malformed,malformed)}
  },prefix)
  expect(result).toEqual({uniqueReorder:true,changed:false,tiedReorder:true,ambiguousReorder:false,duplicateReorder:false,malformedReorder:false,invalidChangeReorder:false,exactEvidence:true})
})
