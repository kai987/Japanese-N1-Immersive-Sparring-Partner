import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations, decodeStorageMutation, type StorageMutation } from '../src/lib/storageMerge.ts'
import { buildCheckpoint, advanceCheckpoint, renderCheckpoint, sealCheckpoint, openCheckpoint, type CheckpointEnvelope } from '../benchmarks/storage/incremental-checkpoint.ts'

type LabRow = { scope: string; id: string; clock: number; raw: string; revision: number }
type LabSnapshot = { revision: number; count: number; rows: LabRow[] }
type Commit = { revision: number; count: number; added: number }
const route = '/__n1_idb_lab__/index.html'
const prefix = 'n1-record-journal-v1:n1-progress:'
const moduleSource = new URL('../benchmarks/storage/indexeddb-prototype.mjs', import.meta.url)

async function installLab(context: BrowserContext) {
  const source = await readFile(moduleSource, 'utf8')
  await context.route('**/__n1_idb_lab__/**', request => {
    const path = new URL(request.request().url()).pathname
    if (path === '/__n1_idb_lab__/prototype.mjs') return request.fulfill({ contentType: 'text/javascript', body: source })
    if (path === route) return request.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>Disposable IndexedDB storage lab</title>' })
    return request.fulfill({ status: 404, body: 'Not found' })
  })
}
function append(page: Page, scope: string, raws: string[], options?: { abortBeforeCommit?: boolean; broadcast?: boolean }): Promise<Commit> {
  return page.evaluate(async ({ scope, raws, options }) => {
    const lab = await import(new URL('prototype.mjs', location.href).href)
    const db = await lab.openJournalLab()
    try { return await db.append(scope, raws, options) } finally { db.close() }
  }, { scope, raws, options })
}
function snapshot(page: Page, scope: string, since = 0): Promise<LabSnapshot> {
  return page.evaluate(async ({ scope, since }) => {
    const lab = await import(new URL('prototype.mjs', location.href).href)
    const db = await lab.openJournalLab()
    try { return await db.readSince(scope, since) } finally { db.close() }
  }, { scope, since })
}
function decodeRows(raws: string[]) {
  return raws.map(raw => {
    const mutation = decodeStorageMutation(JSON.parse(raw))
    assert.ok(mutation, 'Retrieved journal must pass the real production decoder')
    return mutation
  })
}
function reconstruct(raws: string[]) {
  const decoded = decodeProgress(applyStorageMutations(initialProgress, decodeRows(raws)))
  assert.equal(decoded.recovered, false)
  return decoded.value
}
const raw = (id: string, clock: number, changes: StorageMutation['changes']) => JSON.stringify({ version: 1, id, clock, changes })
const mark = (id: string, clock: number, word: string) => raw(id, clock, [{ path: ['vocab', word], kind: 'set', value: 'mastered' }])

test('IndexedDB prototype: atomic batches, idempotent retries, concurrent tabs and missed notifications', async ({ page, context }) => {
  test.setTimeout(90_000)
  await installLab(context)
  const peer = await context.newPage()
  try {
    await Promise.all([page.goto(route), peer.goto(route)])
    const scope = 'lab-correctness', fixture = learningHistory(1000), originals = fixture.entries.map(([, raw]) => raw)
    expect(await append(page, scope, originals)).toEqual({ revision: 1, count: 1000, added: 1000 })
    expect(await append(page, scope, originals)).toEqual({ revision: 1, count: 1000, added: 0 })
    const baseline = await snapshot(peer, scope)
    expect(baseline.revision).toBe(1)
    expect(baseline.count).toBe(1000)
    expect(baseline.rows.map(row => row.raw).sort()).toEqual([...originals].sort())
    assert.deepEqual(reconstruct(baseline.rows.map(row => row.raw)), fixture.expected)
    // Conflict after a valid new row and an explicit aborted transaction must
    // roll back BOTH the append(s) and the committed head.
    await assert.rejects(append(page, scope, [mark('conflict-new',1001,'no-conflict'), originals[0] + ' ']), /Conflicting journal ID/)
    await assert.rejects(append(page, scope, [mark('aborted-new',1002,'no-abort')], { abortBeforeCommit: true }), /Injected lab abort/)
    expect(await snapshot(peer, scope, 1)).toEqual({ revision: 1, count: 1000, rows: [] })
    expect((await snapshot(page,scope)).rows.map(row=>row.raw).sort()).toEqual([...originals].sort())
    await assert.rejects(snapshot(page, scope, 2), /ahead of committed data/)

    // Each independent tab submits an attempt with the same answer/time.
    // Distinct mutation identities must keep BOTH attempts.
    const attempt = { answer: 2, at: '2026-12-08T01:02:03.000Z' }
    const change: StorageMutation['changes'] = [{ path: ['readingAnswers', 'lab-q'], kind: 'set', value: 2 },
      { path: ['readingAttempts','lab-q'], kind: 'attempts', before: [], add: [attempt] }]
    await peer.evaluate(async scope => {
      const lab = await import(new URL('prototype.mjs', location.href).href)
      const state = window as unknown as { labHints: { scope: string; revision: number }[]; stopLabHints: () => void }
      state.labHints = []
      state.stopLabHints = lab.listenForCommit(scope, (message: { scope: string; revision: number }) => state.labHints.push(message))
    }, scope)
    const concurrent = await Promise.all([
      append(page, scope, [raw('lab-attempt-a',1003,change)]),
      append(peer, scope, [raw('lab-attempt-b',1003,change)]),
    ])
    expect(concurrent.map(item=>item.revision).sort((a,b)=>a-b)).toEqual([2,3])
    expect(concurrent.map(item=>item.count).sort((a,b)=>a-b)).toEqual([1001,1002])
    await expect.poll(() => peer.evaluate(() => (window as unknown as { labHints: unknown[] }).labHints.length)).toBeGreaterThan(0)
    const delta = await snapshot(peer, scope, baseline.revision)
    expect(delta.revision).toBe(3)
    expect(delta.count).toBe(1002)
    expect(delta.rows.map(row=>row.id).sort()).toEqual(['lab-attempt-a','lab-attempt-b'])
    const expected = structuredClone(fixture.expected)
    expected.readingAnswers['lab-q'] = 2
    expected.readingAttempts['lab-q'] = [attempt, attempt]
    assert.deepEqual(reconstruct([...baseline.rows,...delta.rows].map(row=>row.raw)),expected)
    // Simulate a lost notification; reconciliation queries committed revision.
    await peer.evaluate(() => (window as unknown as { stopLabHints: () => void }).stopLabHints())
    await append(page,scope,[mark('missed',1004,'lab-missed')],{broadcast:false})
    const missed = await snapshot(peer,scope,3)
    expect(missed.rows.map(row=>row.id)).toEqual(['missed'])
    expect(missed.revision).toBe(4)
    expected.vocab['lab-missed'] = 'mastered'
    await peer.reload()
    const restored = await snapshot(peer,scope)
    expect(restored.count).toBe(1003)
    assert.deepEqual(reconstruct(restored.rows.map(row=>row.raw)),expected)
    // A second scope is independent even when the raw ID is the same.
    expect(await append(peer,'lab-other',[originals[0]])).toEqual({revision:1,count:1,added:1})
    expect((await snapshot(page,scope)).count).toBe(1003)
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 IndexedDB atomicity: '+JSON.stringify({ browser: page.context().browser()?.browserType().name(), seed:1000, final:1003, revisions:4, conflictsRolledBack:true, forcedAbortRolledBack:true, concurrentAttempts:2, missedHintRecovered:true }))
  } finally { await peer.close() }
})

// Matched fixture, actual storage APIs, same Chromium process. The 10k case
// is repeated in three fresh contexts; the 20k/50k capacity cases once each.
// Times include storage requests/transaction completion, not React or full
// replay. Full replay is checked separately against the retrieved bytes.
for (const count of [10000,20000,50000]) test('IndexedDB prototype: storage capacity and raw transport at ' + count + ' rows', async ({ browser, baseURL }) => {
  test.setTimeout(150_000)
  const fixture = learningHistory(count), rounds = count === 10000 ? 3 : 1
  const extra = mark('lab-extra',count+1,'lab-added'), samples = []
  for (let round=0; round<rounds; round++) {
    const context = await browser.newContext({ baseURL })
    try {
      await installLab(context)
      const page = await context.newPage()
      await page.goto(route)
      const result = await page.evaluate(async ({ entries, extra, localFirst, prefix }) => {
        const scope = 'lab-scale'
        const lab = await import(new URL('prototype.mjs', location.href).href)
        const local = () => {
          let accepted=0, failure='', units=0
          let started=performance.now()
          for (const [key,value] of entries) {
            try { localStorage.setItem(key,value); accepted++; units+=key.length+value.length }
            catch(error) { failure=(error as Error).name; break }
          }
          const seedMs=performance.now()-started
          started=performance.now()
          const keys:string[]=[]
          for (let i=0,n=localStorage.length;i<n;i++) {
            const key=localStorage.key(i)
            if(key?.startsWith(prefix)) keys.push(key)
          }
          const rows=keys.map(key=>localStorage.getItem(key))
          const fullReadMs=performance.now()-started
          const stored=new Set(rows)
          const preserved=rows.length===accepted && entries.slice(0,accepted).every(([,raw])=>stored.has(raw))
          let appendMs: number|null=null, appendFailure=''
          if(accepted===entries.length) {
            started=performance.now()
            try { localStorage.setItem(prefix+'lab-extra',extra); appendMs=performance.now()-started }
            catch(error) { appendFailure=(error as Error).name }
          }
          return {accepted,units,failure,preserved,seedMs,fullReadMs,appendMs,appendFailure}
        }
        const indexed = async () => {
          let started=performance.now()
          let db=await lab.openJournalLab()
          const openMs=performance.now()-started
          started=performance.now()
          for(let i=0;i<entries.length;i+=1000) await db.append(scope,entries.slice(i,i+1000).map(([,raw])=>raw),{broadcast:false})
          const seedMs=performance.now()-started
          db.close()
          db=await lab.openJournalLab()
          try {
            started=performance.now()
            const restored=await db.readSince(scope,0) as { revision:number;count:number;rows:{raw:string}[] }
            const fullReadMs=performance.now()-started
            const raws=restored.rows.map(row=>row.raw)
            const stored=new Set(raws)
            const preserved=raws.length===entries.length && entries.every(([,raw])=>stored.has(raw))
            started=performance.now()
            const commit=await db.append(scope,[extra],{broadcast:false}) as {revision:number;count:number;added:number}
            const appendMs=performance.now()-started
            started=performance.now()
            const delta=await db.readSince(scope,restored.revision) as {revision:number;count:number;rows:{raw:string}[]}
            const deltaReadMs=performance.now()-started
            started=performance.now()
            const unchanged=await db.readSince(scope,commit.revision) as {revision:number;count:number;rows:{raw:string}[]}
            const unchangedReadMs=performance.now()-started
            return {accepted:restored.count,preserved,revision:restored.revision,openMs,seedMs,fullReadMs,appendMs,deltaReadMs,unchangedReadMs,
              commit,deltaCount:delta.rows.length,deltaRaw:delta.rows[0]?.raw,unchangedCount:unchanged.rows.length,raws}
          } finally { db.close() }
        }
        // Different storage technologies, same disposable origin, separate
        // stores. Alternate which is measured first for the matched trials.
        const localResult=localFirst?local():undefined
        const indexedResult=await indexed()
        const localFinal=localResult??local()
        return {local:localFinal,indexed:indexedResult}
      }, { entries: fixture.entries, extra, localFirst:round%2===0, prefix })
      expect(result.local.preserved).toBe(true)
      if(result.local.accepted<count) expect(result.local.failure).toBe('QuotaExceededError')
      expect(result.indexed.accepted).toBe(count)
      expect(result.indexed.preserved).toBe(true)
      expect(result.indexed.revision).toBe(Math.ceil(count/1000))
      expect(result.indexed.commit).toEqual({revision:Math.ceil(count/1000)+1,count:count+1,added:1})
      expect(result.indexed.deltaCount).toBe(1)
      expect(result.indexed.deltaRaw).toBe(extra)
      expect(result.indexed.unchangedCount).toBe(0)
      assert.deepEqual(reconstruct(result.indexed.raws),fixture.expected)
      const expected=structuredClone(fixture.expected)
      expected.vocab['lab-added']='mastered'
      assert.deepEqual(reconstruct([...result.indexed.raws,extra]),expected)
      const {raws:_,...indexed}=result.indexed
      const sample={round:round+1,local:result.local,indexed}
      samples.push(sample)
      console.log('N1 IndexedDB scale sample: '+JSON.stringify({count,attempts:fixture.attemptCount,journalTextUnits:fixture.journalTextUnits,...sample}))
    } finally { await context.close() }
  }
  const median=(xs:number[])=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]
  console.log('N1 IndexedDB scale summary: '+JSON.stringify({count,rounds,localAccepted:samples.map(s=>s.local.accepted),
    indexedAccepted:samples.map(s=>s.indexed.accepted),localSeedMs:median(samples.map(s=>s.local.seedMs)),
    localFullReadMs:median(samples.map(s=>s.local.fullReadMs)),indexedSeedMs:median(samples.map(s=>s.indexed.seedMs)),
    indexedFullReadMs:median(samples.map(s=>s.indexed.fullReadMs)),indexedAppendMs:median(samples.map(s=>s.indexed.appendMs)),
    indexedDeltaReadMs:median(samples.map(s=>s.indexed.deltaReadMs)),indexedUnchangedReadMs:median(samples.map(s=>s.indexed.unchangedReadMs)),
    scope:'Raw storage transport only; localStorage partial-capacity cases are not directly comparable.'}))
})


test('IndexedDB prototype: versionchange releases existing adapter connection; blocked upgrade resumes safely', async ({ page, context }) => {
  test.setTimeout(60_000)
  await installLab(context)
  const peer = await context.newPage()
  try {
    await Promise.all([page.goto(route),peer.goto(route)])
    const scope = 'lab-upgrade'
    const original = mark('before-upgrade',1,'lab-upgrade-word')
    await append(page,scope,[original])
    await page.evaluate(async () => {
      const lab = await import(new URL('prototype.mjs',location.href).href)
      const state = window as unknown as { heldLab: any; blocker: IDBDatabase }
      state.heldLab = await lab.openJournalLab()
      // Deliberately hold a legacy connection that does not honor
      // versionchange, so the real upgrade must report blocked.
      state.blocker = await new Promise<IDBDatabase>((resolve,reject)=>{
        const request=indexedDB.open('n1-indexeddb-journal-lab-v1',1)
        request.onsuccess=()=>resolve(request.result)
        request.onerror=()=>reject(request.error)
      })
    })
    await peer.evaluate(() => {
      const state = window as unknown as { blocked: boolean; upgrade: Promise<number> }
      state.blocked=false
      state.upgrade=new Promise<number>((resolve,reject)=>{
        const request=indexedDB.open('n1-indexeddb-journal-lab-v1',2)
        request.onblocked=()=>{state.blocked=true}
        request.onsuccess=()=>{const version=request.result.version;request.result.close();resolve(version)}
        request.onerror=()=>reject(request.error)
      })
    })
    await expect.poll(()=>peer.evaluate(()=>(window as unknown as {blocked:boolean}).blocked)).toBe(true)
    await page.evaluate(()=>(window as unknown as {blocker:IDBDatabase}).blocker.close())
    expect(await peer.evaluate(()=>(window as unknown as {upgrade:Promise<number>}).upgrade)).toBe(2)
    // A former adapter connection must no longer be usable.
    expect(await page.evaluate(async scope=>{
      try { await (window as unknown as {heldLab:any}).heldLab.readSince(scope,0); return false }
      catch(error) { return (error as Error).name==='InvalidStateError' }
    },scope)).toBe(true)
    // An old-version adapter must fail closed, not recreate or erase data.
    await assert.rejects(snapshot(page,scope))
    const preserved = await peer.evaluate(async scope=>{
      const db=await new Promise<IDBDatabase>((resolve,reject)=>{
        const request=indexedDB.open('n1-indexeddb-journal-lab-v1',2)
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
      })
      try {
        return await new Promise<string>((resolve,reject)=>{
          const request=db.transaction('journal','readonly').objectStore('journal').get([scope,'before-upgrade'])
          request.onsuccess=()=>resolve(request.result.raw);request.onerror=()=>reject(request.error)
        })
      } finally { db.close() }
    },scope)
    expect(preserved).toBe(original)
    console.log('N1 IndexedDB upgrade: '+JSON.stringify({browser:page.context().browser()?.browserType().name(),blocked:true,oldConnectionClosed:true,originalPreserved:true}))
  } finally { await peer.close() }
})


test('IndexedDB checkpoint: committed head CAS, rollback, reload, delta and late-operation rebuild',async({page,context})=>{
  test.setTimeout(90_000)
  await installLab(context)
  await page.goto(route)
  const scope='lab-checkpoint',fixture=learningHistory(1000)
  await append(page,scope,fixture.entries.map(([,raw])=>raw))
  const first=await snapshot(page,scope)
  const cp=buildCheckpoint(scope,initialProgress,first)
  assert.deepEqual(renderCheckpoint(cp),fixture.expected)
  const envelope=await sealCheckpoint(cp)
  const save=(target:Page,entry:CheckpointEnvelope,abortBeforeCommit=false):Promise<boolean>=>target.evaluate(async({entry,abortBeforeCommit})=>{
    const lab=await import(new URL('prototype.mjs',location.href).href)
    const db=await lab.openJournalLab()
    try{return await db.saveCheckpoint(entry,{abortBeforeCommit})}finally{db.close()}
  },{entry,abortBeforeCommit})
  const load=(target:Page):Promise<{head:{revision:number;count:number};checkpoint:CheckpointEnvelope|null}>=>target.evaluate(async scope=>{
    const lab=await import(new URL('prototype.mjs',location.href).href)
    const db=await lab.openJournalLab()
    try{return await db.loadCheckpoint(scope)}finally{db.close()}
  },scope)
  await assert.rejects(save(page,envelope,true),/Injected checkpoint abort/)
  expect((await load(page)).checkpoint).toBeNull()
  expect(await save(page,envelope)).toBe(true)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const a=mark('later-a',1001,'checkpoint-a')
    await append(peer,scope,[a])
    expect(await save(page,envelope)).toBe(false)
    await page.reload()
    const loaded=await load(page)
    expect(loaded.head.revision).toBe(2)
    expect(loaded.checkpoint).toEqual(envelope)
    const reopened=await openCheckpoint(loaded.checkpoint!,scope,initialProgress)
    const delta=await snapshot(page,scope,reopened.revision)
    expect(delta.rows).toHaveLength(1)
    const next=advanceCheckpoint(reopened,delta)
    assert.deepEqual(renderCheckpoint(next),reconstruct([...first.rows,...delta.rows].map(r=>r.raw)))
    const updated=await sealCheckpoint(next)
    await assert.rejects(save(peer,updated,true),/Injected checkpoint abort/)
    expect((await load(page)).checkpoint).toEqual(envelope)
    expect(await save(peer,updated)).toBe(true)
    const late=mark('late-b',2,'checkpoint-b')
    await append(peer,scope,[late],{broadcast:false})
    assert.throws(()=>advanceCheckpoint(next, {revision:3,count:1002,rows:[{scope,id:'late-b',clock:2,raw:late,revision:3}]}),/Late operation/)
    const actualLate=await snapshot(page,scope,next.revision)
    assert.throws(()=>advanceCheckpoint(next,actualLate),/Late operation/)
    const all=await snapshot(page,scope)
    const rebuilt=buildCheckpoint(scope,initialProgress,all)
    assert.deepEqual(renderCheckpoint(rebuilt),reconstruct(all.rows.map(r=>r.raw)))
    expect(await save(page,await sealCheckpoint(rebuilt))).toBe(true)
    // Inject accidental corruption only into the derived cache. Never
    // alter the durable journal; full recovery must still be available.
    await peer.evaluate(async scope=>{
      const db=await new Promise<IDBDatabase>((resolve,reject)=>{
        const request=indexedDB.open('n1-indexeddb-journal-lab-v1',1)
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)
      })
      try{
        await new Promise<void>((resolve,reject)=>{
          const tx=db.transaction('checkpoints','readwrite'),store=tx.objectStore('checkpoints'),get=store.get(scope)
          get.onsuccess=()=>store.put({...get.result,payload:get.result.payload+' '})
          tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
        })
      }finally{db.close()}
    },scope)
    await assert.rejects(openCheckpoint((await load(page)).checkpoint!,scope,initialProgress),/checksum/)
    const recovered=await snapshot(peer,scope)
    expect(recovered.rows.map(r=>r.raw)).toEqual(all.rows.map(r=>r.raw))
    const fresh=buildCheckpoint(scope,initialProgress,recovered)
    expect(await save(peer,await sealCheckpoint(fresh))).toBe(true)
    assert.deepEqual(renderCheckpoint(await openCheckpoint((await load(page)).checkpoint!,scope,initialProgress)),reconstruct(all.rows.map(r=>r.raw)))
    expect(await page.evaluate(()=>localStorage.length)).toBe(0)
    console.log('N1 IndexedDB checkpoint: '+JSON.stringify({browser:context.browser()?.browserType().name(),rows:all.count,staleCASRejected:true,
      abortedCachePreserved:true,deltaRows:delta.rows.length,lateRebuilt:true,corruptionRecovered:true,sourceUntouched:true}))
  }finally{await peer.close()}
})
