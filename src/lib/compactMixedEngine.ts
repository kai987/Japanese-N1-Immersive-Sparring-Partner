// Compact IndexedDB journal. No production authority switch yet.
// One immutable, hash-linked compact delta plus head per atomic commit.
// A session replays only newly committed windows; an abort invalidates
// the speculative reader, not the last published immutable projection.
import { CompactMixedJournal,type CompactDelta,type MixedOperation } from './compactMixedJournal.ts'
import type { LearningRecords } from './progressBackup.ts'

const database='n1-compact-mixed-learning-lab-v1'
const budgets={commit:32*1024*1024,base:16*1024*1024,window:4*1024*1024,windowCount:128}
type Head={scope:string;version:1;generation:string;base:string;baseDigest:string;revision:number;count:number;nodeCount:number;digest:string}
type Commit={scope:string;generation:string;revision:number;previousDigest:string;payload:string;digest:string}
export type CompactPending={scope:string;generation:string;id:string;raw:string;digest:string}
const pendingLimits={count:128,textUnits:16*1024*1024}
const integer=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const scopeValid=(v:unknown):v is string=>typeof v==='string'&&/^lab-[a-z0-9-]{1,64}$/.test(v)
const textValid=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max
function rw(db:IDBDatabase,stores=['heads','commits','pending']){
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
const rootDigest=(scope:string,generation:string,base:string)=>hash(JSON.stringify([scope,generation,base]),budgets.base)
const commitDigest=(value:Omit<Commit,'digest'>)=>hash(JSON.stringify([value.scope,value.generation,value.revision,value.previousDigest,value.payload]),budgets.commit)
function checkHead(head:Head,scope:string){
  if(!head||head.scope!==scope||head.version!==1||typeof head.generation!=='string'||!head.generation||
    !textValid(head.base,budgets.base)||!hex(head.baseDigest)||!hex(head.digest)||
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
async function openDatabase(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open(database,2);let blocked=false
    r.onupgradeneeded=event=>{
      if(event.oldVersion<1){
        r.result.createObjectStore('heads',{keyPath:'scope'})
        r.result.createObjectStore('commits',{keyPath:['scope','revision']})
      }
      if(event.oldVersion<2)r.result.createObjectStore('pending',{keyPath:['scope','id']})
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
export async function openCompactMixedSession(scope:string){
  if(!scopeValid(scope))throw Error('Invalid compact engine scope')
  const db=await openDatabase()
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
      cached.baseDigest!==pinned.baseDigest||cached.revision>pinned.revision))
      throw Error('Compact engine generation or head regressed')
    let verified=cached
    if(!reader){
      if(await rootDigest(scope,pinned.generation,pinned.base)!==pinned.baseDigest)throw Error('Compact engine base checksum mismatch')
      reader=new CompactMixedJournal(JSON.parse(pinned.base),pinned.generation)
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
    const result=reader.replay();cached=pinned
    pinnedIdentity={generation:pinned.generation,baseDigest:pinned.baseDigest}
    return {head:{...pinned},records:result.records,mode:result.mode,pages,stores:result.stores,questions:result.questions,maxClock:reader.maxClock()}
  }
  const guardedRefresh=async()=>{try{return await refreshNow()}catch(error){invalidate();throw error}}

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
  async function appendNow(expectedRevision:number,intents:MixedOperation[],abort=false,pending?:CompactPending){
    try{
      if(!integer(expectedRevision))throw Error('Invalid compact expected revision')
      const current=await refreshNow()
      if(!current||!cached||!reader)throw Error('Compact engine not seeded')
      const before=cached
      if(pending&&pending.generation!==before.generation)throw Error('Pending operation belongs to another compact journal')
      const delta=reader.prepare(intents)
      if(expectedRevision>before.revision||delta.rows.length&&expectedRevision!==before.revision)
        throw Error('Stale compact engine revision')
      if(!delta.rows.length&&!pending)return {...current,added:0}
      if(delta.rows.length)reader.accept(delta)
      const result=reader.replay(),next=delta.rows.length?await seal(scope,before,delta):{head:before,commit:null}
      const tx=rw(db),heads=tx.objectStore('heads'),commits=tx.objectStore('commits'),queue=tx.objectStore('pending')
      await transact<boolean>(tx,(done,fail)=>{
        const h=heads.get(scope),p=pending?queue.get([scope,pending.id]):undefined
        let checks=0
        const finish=()=>{
          if(++checks!==(p?2:1))return
          try{
            if(JSON.stringify(h.result)!==JSON.stringify(before))throw Error('Stale compact engine revision')
            if(p&&JSON.stringify(p.result)!==JSON.stringify(pending))throw Error('Compact pending record changed')
            if(next.commit){commits.add(next.commit);heads.put(next.head)}
            if(pending)queue.delete([scope,pending.id])
            if(abort){fail(Error('Injected compact append abort'));return}
            done(true)
          }catch(error){fail(error)}
        }
        h.onsuccess=finish;if(p)p.onsuccess=finish
      })
      cached=next.head
      return {head:{...next.head},records:result.records,mode:result.mode,pages:current.pages,
        stores:result.stores,questions:result.questions,added:delta.rows.length,maxClock:reader.maxClock()}
    }catch(error){invalidate();throw error}
  }

  return {
    refresh:()=>serial(guardedRefresh),
    seed:(inputBase:LearningRecords,inputDelta:CompactDelta,abort=false)=>{
      const base=structuredClone(inputBase),delta=structuredClone(inputDelta)
      return serial(async()=>{
      if(pinnedIdentity)throw Error('Compact engine session already seeded')
      const staged=new CompactMixedJournal(base,delta.generation)
      staged.accept(delta)
      const result=staged.replay(),baseText=JSON.stringify(staged.snapshotBase())
      const baseDigest=await rootDigest(scope,delta.generation,baseText)
      const initial:Head={scope,version:1,generation:delta.generation,base:baseText,baseDigest,revision:0,count:0,nodeCount:0,digest:baseDigest}
      const next=delta.rows.length?await seal(scope,initial,delta):{head:initial,commit:null}
      const tx=rw(db),heads=tx.objectStore('heads'),commits=tx.objectStore('commits')
      await transact<boolean>(tx,(done,fail)=>{
        const h=heads.get(scope),r=commits.count(IDBKeyRange.bound([scope],[scope,[]],false,true)),p=tx.objectStore('pending').count(IDBKeyRange.bound([scope],[scope,[]],false,true))
        let checks=0
        const finish=()=>{
          if(++checks!==3)return
          try{
            if(h.result!==undefined||r.result!==0||p.result!==0)throw Error('Compact engine destination is not empty')
            heads.add(next.head);if(next.commit)commits.add(next.commit)
            if(abort){fail(Error('Injected compact seed abort'));return}
            done(true)
          }catch(error){fail(error)}
        }
        h.onsuccess=finish;r.onsuccess=finish;p.onsuccess=finish
      })
      reader=staged;cached=next.head;pinnedIdentity={generation:next.head.generation,baseDigest:next.head.baseDigest}
      return {head:{...next.head},records:result.records,maxClock:staged.maxClock()}
      })
    },
    append:(expectedRevision:number,input:MixedOperation[],abort=false)=>{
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
