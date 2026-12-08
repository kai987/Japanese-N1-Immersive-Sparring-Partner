// Compact IndexedDB journal. No production authority switch yet.
// One immutable, hash-linked compact delta plus head per atomic commit.
// A session replays only newly committed windows; an abort invalidates
// the speculative reader, not the last published immutable projection.
import { CompactMixedJournal,type CompactDelta,type MixedOperation,type CompactReplayMode,type EventReplayStrategy } from './compactMixedJournal.ts'
import type { LearningRecords } from './progressBackup.ts'
import {anchorLegacySource,planLegacyReconciliation,assertNewEventOperations,assertLegacyHistoryCovered,type LegacyFrontier} from './legacyReconciliation.ts'
import type {LearningSource} from '../../benchmarks/storage/learning-cutover-admission.ts'
import {productionCompactDatabase,productionCompactScope} from './learningAuthority.ts'
export {productionCompactDatabase,productionCompactScope} from './learningAuthority.ts'
import {stableValue,decodeStorageMutation} from './storageMerge.ts'

const database='n1-compact-mixed-learning-lab-v1'
export const compactArchiveBudget=128*1024*1024
const archiveBudget=96*1024*1024
const budgets={commit:32*1024*1024,base:16*1024*1024,window:4*1024*1024,windowCount:128}
type Head={scope:string;version:1;generation:string;base:string;baseDigest:string;revision:number;count:number;nodeCount:number;digest:string;mode?:CompactReplayMode}
type FrontierRow={scope:string;generation:string;raw:string;digest:string}
type Commit={scope:string;generation:string;revision:number;previousDigest:string;payload:string;digest:string}
export type CompactPending={scope:string;generation:string;id:string;raw:string;digest:string}
const pendingLimits={count:128,textUnits:16*1024*1024}
const integer=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const scopeValid=(v:unknown):v is string=>typeof v==='string'&&/^lab-[a-z0-9-]{1,64}$/.test(v)
const textValid=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max
function rw(db:IDBDatabase,stores=['heads','commits','pending','legacy']){
  try{return db.transaction(stores,'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&!(error instanceof DOMException&&error.name==='NotSupportedError'))throw error
    return db.transaction(stores,'readwrite')
  }
}
function transact<T>(tx:IDBTransaction,work:(done:(value:T)=>void,fail:(error:unknown)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    let result:T|undefined,failure:unknown
    const fail=(error:unknown)=>{failure=error;try{tx.abort()}catch{}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing compact engine transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Compact engine transaction aborted'))
    try{work(value=>{result=value},fail)}catch(error){fail(error)}
  })
}
async function hash(text:string,max:number){
  if(text.length>max)throw Error('Compact engine payload budget exceeded')
  const bytes=new TextEncoder().encode(text)
  if(bytes.byteLength>max)throw Error('Compact engine byte budget exceeded')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
}
const rootDigest=(scope:string,generation:string,base:string,mode:CompactReplayMode='legacy-v1')=>
  hash(JSON.stringify(mode==='legacy-v1'?[scope,generation,base]:[scope,generation,mode,base]),budgets.base)
const commitDigest=(value:Omit<Commit,'digest'>)=>hash(JSON.stringify([value.scope,value.generation,value.revision,value.previousDigest,value.payload]),budgets.commit)
function checkHead(head:Head,scope:string){
  if(!head||head.scope!==scope||head.version!==1||typeof head.generation!=='string'||!head.generation||
    !textValid(head.base,budgets.base)||!hex(head.baseDigest)||!hex(head.digest)||
    (head.mode!==undefined&&head.mode!=='event-v2'&&head.mode!=='legacy-v1')||
    !integer(head.revision)||!integer(head.count)||!integer(head.nodeCount)||head.revision>head.count||
    (head.count===0)!==(head.revision===0)||(!head.count&&head.nodeCount)||
    (head.revision===0&&head.digest!==head.baseDigest))throw Error('Invalid compact engine head')
  return head
}
async function seal(scope:string,previous:Head,delta:CompactDelta){
  const payload=JSON.stringify(delta)
  const body={scope,generation:previous.generation,revision:delta.revision,previousDigest:previous.digest,payload}
  const commit:Commit={...body,digest:await commitDigest(body)}
  const head:Head={...previous,revision:delta.revision,count:delta.count,nodeCount:delta.nodeCount,digest:commit.digest}
  return {commit,head}
}
function readHead(db:IDBDatabase,scope:string){
  const tx=db.transaction('heads','readonly')
  return transact<Head|null>(tx,done=>{
    const r=tx.objectStore('heads').get(scope)
    r.onsuccess=()=>done(r.result??null)
  })
}
function readWindow(db:IDBDatabase,scope:string,since:number,through:number){
  const tx=db.transaction('commits','readonly')
  return transact<Commit[]>(tx,(done,fail)=>{
    const range=IDBKeyRange.bound([scope,since],[scope,through],true,false)
    const request=tx.objectStore('commits').openCursor(range)
    let units=0;const result:Commit[]=[]
    request.onsuccess=()=>{
      try{
        const cursor=request.result
        if(!cursor){done(result);return}
        const row:Commit=cursor.value
        if(!textValid(row.payload,budgets.commit))throw Error('Invalid compact commit payload')
        if(result.length&&(units+row.payload.length>budgets.window||result.length>=budgets.windowCount)){done(result);return}
        result.push(row);units+=row.payload.length;cursor.continue()
      }catch(error){fail(error)}
    }
  })
}
async function openDatabase(name=database){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open(name,3);let blocked=false
    r.onupgradeneeded=event=>{
      if(event.oldVersion<1){
        r.result.createObjectStore('heads',{keyPath:'scope'})
        r.result.createObjectStore('commits',{keyPath:['scope','revision']})
      }
      if(event.oldVersion<2)r.result.createObjectStore('pending',{keyPath:['scope','id']})
      if(event.oldVersion<3)r.result.createObjectStore('legacy',{keyPath:'scope'})
    }
    r.onblocked=()=>{blocked=true;reject(Error('Compact engine open blocked'))}
    r.onerror=()=>reject(r.error??Error('Compact engine open failed'))
    r.onsuccess=()=>{
      if(blocked){r.result.close();return}
      r.result.onversionchange=()=>r.result.close()
      resolve(r.result)
    }
  })
}
export function openCompactMixedSession(scope:string){
  if(!scopeValid(scope)||scope===productionCompactScope)throw Error('Invalid compact engine scope')
  return openSession(scope,database)
}
export function openProductionCompactSession(strategy:EventReplayStrategy='incremental'){return openSession(productionCompactScope,productionCompactDatabase,strategy)}
async function openSession(scope:string,name:string,strategy:EventReplayStrategy='incremental'){
  if(strategy!=='incremental'&&strategy!=='reference')throw Error('Invalid event replay strategy')
  const db=await openDatabase(name)
  let cached:Head|null=null,reader:CompactMixedJournal|null=null,closed=false,tail:Promise<unknown>=Promise.resolve()
  let pinnedIdentity:{generation:string;baseDigest:string}|null=null
  const serial=<T>(work:()=>Promise<T>)=>{
    const task=tail.then(async()=>{if(closed)throw Error('Compact engine session closed');return work()})
    tail=task.catch(()=>{});return task
  }
  const invalidate=()=>{reader=null;cached=null}
  async function refreshNow(){
    const raw=await readHead(db,scope)
    if(!raw){
      if(pinnedIdentity)throw Error('Compact engine head disappeared')
      return null
    }
    const pinned=checkHead(raw,scope)
    if(pinnedIdentity&&(pinnedIdentity.generation!==pinned.generation||pinnedIdentity.baseDigest!==pinned.baseDigest))
      throw Error('Compact engine journal identity changed')
    if(cached&&(cached.generation!==pinned.generation||cached.base!==pinned.base||
      cached.baseDigest!==pinned.baseDigest||cached.mode!==pinned.mode||cached.revision>pinned.revision))
      throw Error('Compact engine generation or head regressed')
    let verified=cached
    if(!reader){
      if(await rootDigest(scope,pinned.generation,pinned.base,pinned.mode)!==pinned.baseDigest)throw Error('Compact engine base checksum mismatch')
      reader=new CompactMixedJournal(JSON.parse(pinned.base),pinned.generation,pinned.mode)
      verified={...pinned,revision:0,count:0,nodeCount:0,digest:pinned.baseDigest}
    }
    if(!verified)throw Error('Missing compact reader boundary')
    let pages=0
    while(verified.revision<pinned.revision){
      const window=await readWindow(db,scope,verified.revision,pinned.revision)
      if(!window.length)throw Error('Missing compact committed window')
      for(const commit of window){
        if(commit.scope!==scope||commit.generation!==pinned.generation||!integer(commit.revision)||
          commit.revision<=verified.revision||commit.revision>pinned.revision||
          commit.previousDigest!==verified.digest||!hex(commit.digest)||await commitDigest(commit)!==commit.digest)
          throw Error('Compact commit chain mismatch')
        const delta=JSON.parse(commit.payload) as CompactDelta
        if(delta.revision!==commit.revision||delta.fromRevision!==verified.revision)throw Error('Compact commit boundary mismatch')
        reader.accept(delta)
        verified={...verified,revision:delta.revision,count:delta.count,nodeCount:delta.nodeCount,digest:commit.digest}
      }
      pages++
      if(verified.revision<pinned.revision)await new Promise(resolve=>setTimeout(resolve,0))
    }
    if(verified.revision!==pinned.revision||verified.count!==pinned.count||verified.nodeCount!==pinned.nodeCount||
      verified.digest!==pinned.digest)throw Error('Compact pinned head mismatch')
    const result=replay(reader);cached=pinned
    const anchored=pinned.mode==='event-v2'?JSON.parse((await readFrontier()).raw) as LegacyFrontier:null
    if(anchored)assertNewEventOperations(anchored,[])
    pinnedIdentity={generation:pinned.generation,baseDigest:pinned.baseDigest}
    return {head:{...pinned},records:result.records,mode:result.mode,pages,stores:result.stores,questions:result.questions,maxClock:Math.max(reader.maxClock(),anchored?.anchorClock??0)}
  }
  const guardedRefresh=async()=>{try{return await refreshNow()}catch(error){invalidate();throw error}}
  const production=name===productionCompactDatabase
  const replay=(journal:CompactMixedJournal)=>strategy==='reference'?journal.replayReference():journal.replay()

  const pendingRange=()=>IDBKeyRange.bound([scope],[scope,[]],false,true)
  const validBatchId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=512
  const pendingDigest=(p:Omit<CompactPending,'digest'>)=>hash(JSON.stringify([p.scope,p.generation,p.id,p.raw]),budgets.commit)
  async function pendingRows(){
    const tx=db.transaction(['heads','pending'],'readonly')
    const rows=await transact<CompactPending[]>(tx,(done,fail)=>{
      const h=tx.objectStore('heads').get(scope),p=tx.objectStore('pending').getAll(pendingRange(),pendingLimits.count+1)
      let checks=0
      const finish=()=>{
        if(++checks!==2)return
        try{
          const head=h.result as Head|undefined,items=p.result as CompactPending[]
          if(!head&&items.length)throw Error('Orphan compact pending records')
          if(items.length>pendingLimits.count||items.some(item=>!item||item.scope!==scope||
            item.generation!==head?.generation||!validBatchId(item.id)||!textValid(item.raw,pendingLimits.textUnits)||!hex(item.digest))||
            items.reduce((n,item)=>n+item.raw.length,0)>pendingLimits.textUnits)throw Error('Invalid compact pending records')
          done(items)
        }catch(error){fail(error)}
      }
      h.onsuccess=finish;p.onsuccess=finish
    })
    for(const row of rows)if(await pendingDigest(row)!==row.digest)throw Error('Compact pending checksum mismatch')
    return rows
  }
  async function appendNow(expectedRevision:number,intents:MixedOperation[],abort=false,pending?:CompactPending,
    bridge?:{previous:FrontierRow;next:FrontierRow}){
    try{
      if(!integer(expectedRevision))throw Error('Invalid compact expected revision')
      const current=await refreshNow()
      if(!current||!cached||!reader)throw Error('Compact engine not seeded')
      const before=cached
      if(pending&&pending.generation!==before.generation)throw Error('Pending operation belongs to another compact journal')
      if(bridge&&(before.mode!=='event-v2'||bridge.next.generation!==before.generation))throw Error('Legacy bridge identity changed')
      const anchored=before.mode==='event-v2'?JSON.parse((bridge?.previous??await readFrontier()).raw) as LegacyFrontier:null
      if(anchored)assertNewEventOperations(anchored,intents)
      const delta=reader.prepare(intents)
      if(expectedRevision>before.revision||delta.rows.length&&expectedRevision!==before.revision)
        throw Error('Stale compact engine revision')
      if(!delta.rows.length&&!pending&&!bridge)return {...current,added:0}
      if(delta.rows.length)reader.accept(delta)
      const result=replay(reader)
      if(bridge)assertLegacyHistoryCovered(result.records,(JSON.parse(bridge.next.raw) as LegacyFrontier).source)
      const next=delta.rows.length?await seal(scope,before,delta):{head:before,commit:null}
      const tx=rw(db),heads=tx.objectStore('heads'),commits=tx.objectStore('commits'),queue=tx.objectStore('pending')
      await transact<boolean>(tx,(done,fail)=>{
        const h=heads.get(scope),p=pending?queue.get([scope,pending.id]):undefined
        const legacy=tx.objectStore('legacy'),l=bridge?legacy.get(scope):undefined
        let checks=0
        const finish=()=>{
          if(++checks!==1+(p?1:0)+(l?1:0))return
          try{
            if(JSON.stringify(h.result)!==JSON.stringify(before))throw Error('Stale compact engine revision')
            if(p&&JSON.stringify(p.result)!==JSON.stringify(pending))throw Error('Compact pending record changed')
            if(l&&JSON.stringify(l.result)!==JSON.stringify(bridge?.previous))throw Error('Stale legacy reconciliation frontier')
            if(next.commit){commits.add(next.commit);heads.put(next.head)}
            if(pending)queue.delete([scope,pending.id])
            if(bridge)legacy.put(bridge.next)
            if(abort){fail(Error('Injected compact append abort'));return}
            done(true)
          }catch(error){fail(error)}
        }
        h.onsuccess=finish;if(p)p.onsuccess=finish;if(l)l.onsuccess=finish
      })
      cached=next.head
      return {head:{...next.head},records:result.records,mode:result.mode,pages:current.pages,
        stores:result.stores,questions:result.questions,added:delta.rows.length,maxClock:Math.max(reader.maxClock(),anchored?.anchorClock??0)}
    }catch(error){invalidate();throw error}
  }


  const frontierDigest=(row:Omit<FrontierRow,'digest'>)=>hash(JSON.stringify([row.scope,row.generation,row.raw]),budgets.commit)
  async function sealFrontier(generation:string,value:LegacyFrontier){
    const body={scope,generation,raw:JSON.stringify(value)}
    return {...body,digest:await frontierDigest(body)}
  }
  async function readFrontier(){
    const tx=db.transaction('legacy','readonly')
    const row=await transact<FrontierRow|null>(tx,done=>{
      const r=tx.objectStore('legacy').get(scope)
      r.onsuccess=()=>done(r.result??null)
    })
    if(!row||row.scope!==scope||row.generation!==cached?.generation||!textValid(row.raw,budgets.commit)||
      !hex(row.digest)||await frontierDigest(row)!==row.digest)throw Error('Invalid legacy reconciliation frontier')
    return row
  }

  async function seedNow(base:LearningRecords,delta:CompactDelta,abort=false,frontier?:LegacyFrontier){
      if(pinnedIdentity)throw Error('Compact engine session already seeded')
      const mode:CompactReplayMode=frontier?'event-v2':'legacy-v1'
      const staged=new CompactMixedJournal(base,delta.generation,mode)
      staged.accept(delta)
      const result=replay(staged),baseText=JSON.stringify(staged.snapshotBase())
      const baseDigest=await rootDigest(scope,delta.generation,baseText,mode)
      const legacy=frontier?await sealFrontier(delta.generation,frontier):undefined
      const initial:Head={scope,version:1,generation:delta.generation,base:baseText,baseDigest,revision:0,count:0,nodeCount:0,digest:baseDigest,...(frontier?{mode}: {})}
      const next=delta.rows.length?await seal(scope,initial,delta):{head:initial,commit:null}
      const tx=rw(db),heads=tx.objectStore('heads'),commits=tx.objectStore('commits')
      await transact<boolean>(tx,(done,fail)=>{
        const h=heads.get(scope),r=commits.count(IDBKeyRange.bound([scope],[scope,[]],false,true)),p=tx.objectStore('pending').count(IDBKeyRange.bound([scope],[scope,[]],false,true)),l=tx.objectStore('legacy').get(scope)
        let checks=0
        const finish=()=>{
          if(++checks!==4)return
          try{
            if(h.result!==undefined||r.result!==0||p.result!==0||l.result!==undefined)throw Error('Compact engine destination is not empty')
            heads.add(next.head);if(next.commit)commits.add(next.commit)
            if(legacy)tx.objectStore('legacy').add(legacy)
            if(abort){fail(Error('Injected compact seed abort'));return}
            done(true)
          }catch(error){fail(error)}
        }
        h.onsuccess=finish;r.onsuccess=finish;p.onsuccess=finish;l.onsuccess=finish
      })
      reader=staged;cached=next.head;pinnedIdentity={generation:next.head.generation,baseDigest:next.head.baseDigest}
      return {head:{...next.head},records:result.records,maxClock:Math.max(staged.maxClock(),frontier?.anchorClock??0)}
  }


  // Pin head, frontier, committed chain and pending work in one readonly
  // transaction. Accumulate bounded windows using a cursor, not getAll.
  async function captureArchive(){
    const tx=db.transaction(['heads','commits','pending','legacy'],'readonly')
    return transact<{head:Head;commits:Commit[];frontier:FrontierRow|null;pending:CompactPending[]}>(tx,(done,fail)=>{
      const h=tx.objectStore('heads').get(scope),f=tx.objectStore('legacy').get(scope)
      const commits:Commit[]=[],pending:CompactPending[]=[]
      let units=0,remaining=4
      const account=(item:unknown)=>{
        units+=JSON.stringify(item).length
        if(units>archiveBudget)throw Error('Compact archive text budget exceeded')
      }
      const finish=()=>{
        if(--remaining)return
        try{
          if(!h.result)throw Error('Compact journal not seeded')
          done({head:h.result,commits,frontier:f.result??null,pending})
        }catch(e){fail(e)}
      }
      h.onsuccess=()=>{try{account(h.result??null);finish()}catch(e){fail(e)}}
      f.onsuccess=()=>{try{account(f.result??null);finish()}catch(e){fail(e)}}
      const scan=<T>(store:string,items:T[],limit:number)=>{
        const r=tx.objectStore(store).openCursor(IDBKeyRange.bound([scope],[scope,[]],false,true))
        r.onsuccess=()=>{
          try{
            const cursor=r.result
            if(!cursor){finish();return}
            if(items.length>=limit)throw Error('Compact archive record budget exceeded')
            account(cursor.value);items.push(cursor.value);cursor.continue()
          }catch(e){fail(e)}
        }
      }
      scan('commits',commits,100000);scan('pending',pending,pendingLimits.count)
    })
  }
  type ArchiveData=Awaited<ReturnType<typeof captureArchive>>
  async function validateArchive(data:ArchiveData){
    if(!data||typeof data!=='object'||!Array.isArray(data.commits)||!Array.isArray(data.pending)||
      data.commits.length>100000||data.pending.length>pendingLimits.count)throw Error('Invalid compact archive structure')
    const h=checkHead(data.head,scope)
    if(production&&h.mode!=='event-v2')throw Error('Production archive requires anchored replay mode')
    if(await rootDigest(scope,h.generation,h.base,h.mode)!==h.baseDigest)throw Error('Compact archive base checksum mismatch')
    const journal=new CompactMixedJournal(JSON.parse(h.base),h.generation,h.mode)
    let frontier:LegacyFrontier|null=null
    if(h.mode==='event-v2'){
      const row=data.frontier
      if(!row||row.scope!==scope||row.generation!==h.generation||!textValid(row.raw,budgets.commit)||
        !hex(row.digest)||await frontierDigest(row)!==row.digest)throw Error('Invalid compact archive frontier')
      frontier=JSON.parse(row.raw)
      if(!frontier)throw Error('Missing legacy frontier')
      // Reconstruct and compare the actual historic anchor from its raw
      // projections and original row identities, not a mutable cache.
      const names=new Set(frontier.anchorNames)
      const original:LearningSource={version:1,stores:frontier.source.stores.map((s,i)=>({
        key:s.key,projection:frontier!.baseProjections[i],rows:s.rows.filter(row=>names.has(row.name))}))}
      const expected=anchorLegacySource(original)
      if(stableValue(expected.base)!==stableValue(JSON.parse(h.base))||
        stableValue(expected.frontier.anchorNames)!==stableValue(frontier.anchorNames)||
        expected.frontier.anchorClock!==frontier.anchorClock)throw Error('Compact archive historic anchor mismatch')
      planLegacyReconciliation(frontier,frontier.source)
    }else if(data.frontier!==null)throw Error('Unexpected compact archive frontier')
    let previous=h.baseDigest
    for(const commit of data.commits){
      if(!commit||commit.scope!==scope||commit.generation!==h.generation||commit.previousDigest!==previous||
        !textValid(commit.payload,budgets.commit)||!hex(commit.digest)||await commitDigest(commit)!==commit.digest)
        throw Error('Compact archive commit chain mismatch')
      const delta=JSON.parse(commit.payload) as CompactDelta
      if(delta.revision!==commit.revision)throw Error('Compact archive revision mismatch')
      if(frontier){
        // Full reader admission checks shape and identity; additionally
        // no event in this chain may duplicate the historic anchor.
        assertNewEventOperations(frontier,delta.rows.map(r=>({store:r.store,mutation:{version:1,id:r.id,clock:r.clock,changes:[]}})))
      }
      journal.accept(delta);previous=commit.digest
    }
    const stats=journal.stats()
    if(stats.revision!==h.revision||stats.count!==h.count||stats.nodeCount!==h.nodeCount||previous!==h.digest)
      throw Error('Compact archive head mismatch')
    if(frontier){
      const names=new Set(frontier.anchorNames)
      for(const store of frontier.source.stores)for(const row of store.rows)if(!names.has(row.name)){
        const mutation=decodeStorageMutation(JSON.parse(row.raw))
        if(!mutation||journal.prepare([{store:store.key,mutation}]).rows.length)
          throw Error('Compact archive missing reconciled legacy operation')
      }
    }
    // Use the independent conservative replay when verifying portable
    // archives, even if the active writer uses the faster projection.
    const records=journal.replayReference().records
    if(frontier)assertLegacyHistoryCovered(records,frontier.source)
    const pendingIds=new Set<string>(),allPending:MixedOperation[]=[]
    let units=0
    for(const row of data.pending){
      if(!row||row.scope!==scope||row.generation!==h.generation||!validBatchId(row.id)||
        pendingIds.has(row.id)||!textValid(row.raw,pendingLimits.textUnits)||!hex(row.digest)||
        await pendingDigest(row)!==row.digest)throw Error('Invalid compact archive pending evidence')
      pendingIds.add(row.id);units+=row.raw.length
      if(units>pendingLimits.textUnits)throw Error('Compact archive pending budget exceeded')
      const intents=JSON.parse(row.raw)
      if(!Array.isArray(intents)||!intents.length||intents.length>128)throw Error('Invalid compact archive pending batch')
      if(frontier)assertNewEventOperations(frontier,intents)
      allPending.push(...intents)
    }
    // Reject conflicting operation IDs across different batches as well
    // as within each batch, without publishing their uncommitted state.
    journal.prepare(allPending)
    return records
  }
  async function encodeArchive(memory:{id:string;intents:MixedOperation[]}[]){
    const data=await captureArchive()
    // Include this window's detached queue, including memory-only work
    // after a failed stage. A peer's already committed exact IDs remain
    // idempotent on restore. Do not discard any pending evidence.
    for(const item of memory){
      if(!validBatchId(item.id))throw Error('Invalid compact archive memory batch')
      const raw=JSON.stringify(item.intents)
      if(!textValid(raw,pendingLimits.textUnits))throw Error('Compact archive memory budget exceeded')
      const old=data.pending.find(row=>row.id===item.id)
      if(old){if(old.raw!==raw)throw Error('Conflicting compact archive pending evidence');continue}
      const body={scope,generation:data.head.generation,id:item.id,raw}
      data.pending.push({...body,digest:await pendingDigest(body)})
    }
    await validateArchive(data)
    const payload=JSON.stringify(data)
    const digest=await hash(payload,archiveBudget)
    const text=JSON.stringify({format:'n1-compact-learning-archive',version:1,payload,digest})
    if(new TextEncoder().encode(text).byteLength>compactArchiveBudget)throw Error('Compact archive byte budget exceeded')
    return text
  }
  async function restoreArchive(text:string,abort=false,expectedGeneration?:string){
    if(!textValid(text,compactArchiveBudget)||new TextEncoder().encode(text).byteLength>compactArchiveBudget)throw Error('Compact archive input budget exceeded')
    const envelope=JSON.parse(text)
    if(!envelope||envelope.format!=='n1-compact-learning-archive'||envelope.version!==1||
      !textValid(envelope.payload,archiveBudget)||!hex(envelope.digest)||
      await hash(envelope.payload,archiveBudget)!==envelope.digest)throw Error('Compact archive checksum mismatch')
    const data=JSON.parse(envelope.payload) as ArchiveData
    const records=await validateArchive(data)
    if(expectedGeneration&&data.head.generation!==expectedGeneration)throw Error('Compact archive generation mismatch')
    if(production&&!expectedGeneration)throw Error('Production restore requires known generation')
    const tx=rw(db)
    await transact<boolean>(tx,(done,fail)=>{
      const range=IDBKeyRange.bound([scope],[scope,[]],false,true)
      const heads=tx.objectStore('heads'),commits=tx.objectStore('commits'),legacy=tx.objectStore('legacy'),pending=tx.objectStore('pending')
      const h=heads.get(scope),c=commits.count(range),f=legacy.get(scope),p=pending.count(range)
      let n=0
      const finish=()=>{
        if(++n!==4)return
        try{
          if(h.result!==undefined||c.result||f.result!==undefined||p.result)throw Error('Compact archive restore destination is not empty')
          heads.add(data.head)
          for(const row of data.commits)commits.add(row)
          if(data.frontier)legacy.add(data.frontier)
          for(const row of data.pending)pending.add(row)
          if(abort){fail(Error('Injected compact restore abort'));return}
          done(true)
        }catch(e){fail(e)}
      }
      h.onsuccess=finish;c.onsuccess=finish;f.onsuccess=finish;p.onsuccess=finish
    })
    invalidate()
    return {generation:data.head.generation,records,pending:data.pending.length}
  }

  return {
    exportArchive:(memory:{id:string;intents:MixedOperation[]}[] = [])=>{
      const frozen=structuredClone(memory)
      return serial(()=>encodeArchive(frozen))
    },
    restoreArchive:(text:string,abort=false,expectedGeneration?:string)=>serial(()=>restoreArchive(text,abort,expectedGeneration)),
    refresh:()=>serial(guardedRefresh),
    seed:(base:LearningRecords,delta:CompactDelta,abort=false)=>{
      if(production)throw Error('Production journal requires verified legacy anchor')
      const frozenBase=structuredClone(base),frozenDelta=structuredClone(delta)
      return serial(()=>seedNow(frozenBase,frozenDelta,abort))
    },
    seedLegacy:(input:LearningSource,generation:string,abort=false)=>{
      const source=structuredClone(input)
      return serial(async()=>{
        const {base,frontier}=anchorLegacySource(source)
        const staged=new CompactMixedJournal(base,generation,'event-v2')
        return seedNow(staged.snapshotBase(),staged.snapshot(),abort,frontier)
      })
    },
    reconcileLegacy:(input:LearningSource,expectedRevision:number,abort=false)=>{
      const source=structuredClone(input)
      return serial(async()=>{
        const current=await guardedRefresh()
        if(!current||current.head.mode!=='event-v2')throw Error('Legacy bridge requires an anchored event journal')
        if(expectedRevision!==current.head.revision)throw Error('Stale compact engine revision')
        const previous=await readFrontier(),frontier=JSON.parse(previous.raw) as LegacyFrontier
        if(JSON.stringify(frontier.source)===JSON.stringify(source))return {...current,added:0}
        const plan=planLegacyReconciliation(frontier,source)
        if(!plan.changed)return {...current,added:0}
        const next=await sealFrontier(current.head.generation,plan.frontier)
        return appendNow(expectedRevision,plan.operations,abort,undefined,{previous,next})
      })
    },
    append:(expectedRevision:number,input:MixedOperation[],abort=false)=>{
      if(production)throw Error('Production writes require durable pending delivery')
      const intents=structuredClone(input)
      return serial(()=>appendNow(expectedRevision,intents,abort))
    },
    stage:(id:string,input:MixedOperation[],abort=false)=>{
      const raw=JSON.stringify(input)
      return serial(async()=>{
        if(!validBatchId(id)||!Array.isArray(input)||!textValid(raw,pendingLimits.textUnits))throw Error('Invalid compact pending batch')
        const current=await guardedRefresh()
        if(!current||!cached||!reader)throw Error('Compact engine not seeded')
        // Validate the detached JSON intent before staging. A later commit
        // can still reject an exhausted output budget; the evidence stays.
        const intents=JSON.parse(raw) as MixedOperation[]
        if(!intents.length||intents.length>128)throw Error('Invalid compact pending batch')
        if(cached.mode==='event-v2')assertNewEventOperations(JSON.parse((await readFrontier()).raw),intents)
        reader.prepare(intents)
        const previous=cached,body={scope,generation:previous.generation,id,raw}
        const row:CompactPending={...body,digest:await pendingDigest(body)}
        const tx=rw(db),heads=tx.objectStore('heads'),queue=tx.objectStore('pending')
        return transact<{alreadyStaged:boolean}>(tx,(done,fail)=>{
          const h=heads.get(scope),p=queue.getAll(pendingRange(),pendingLimits.count+1)
          let checks=0
          const finish=()=>{
            if(++checks!==2)return
            try{
              if(JSON.stringify(h.result)!==JSON.stringify(previous))throw Error('Stale compact engine revision')
              const items=p.result as CompactPending[]
              const old=items.find(item=>item.id===id)
              if(old){
                if(JSON.stringify(old)!==JSON.stringify(row))throw Error('Conflicting compact pending batch ID')
                done({alreadyStaged:true});return
              }
              if(items.length>=pendingLimits.count||items.some(item=>item.generation!==row.generation||!textValid(item.raw,pendingLimits.textUnits))||
                items.reduce((n,item)=>n+item.raw.length,row.raw.length)>pendingLimits.textUnits)
                throw Error('Compact pending capacity exceeded')
              queue.add(row)
              if(abort){fail(Error('Injected compact stage abort'));return}
              done({alreadyStaged:false})
            }catch(error){fail(error)}
          }
          h.onsuccess=finish;p.onsuccess=finish
        })
      })
    },
    pending:()=>serial(pendingRows),
    deliver:(id:string,expectedRevision:number,abort=false)=>serial(async()=>{
      if(!validBatchId(id))throw Error('Invalid compact pending batch ID')
      const pending=(await pendingRows()).find(row=>row.id===id)
      if(!pending)return null
      return appendNow(expectedRevision,JSON.parse(pending.raw),abort,pending)
    }),
    close(){closed=true;db.close();invalidate()},
  }
}
