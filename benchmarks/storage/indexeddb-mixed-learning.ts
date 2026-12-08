// EXPERIMENT ONLY. Four-store journal engine on an isolated IndexedDB.
// Preserve exact v1 operations and the immutable captured base. No legacy
// writer redirection, source deletion or production activation.
import { validateLearningSource,learningSourceDigest,type LearningSource,type StoreKey } from './learning-cutover-admission.ts'
import { storageJournalPrefix,decodeStorageMutation,type StorageMutation } from '../../src/lib/storageMerge.ts'
import { learningRecordKeys } from '../../src/lib/progressBackup.ts'

export type MixedIntent={store:StoreKey;mutation:StorageMutation}
type Head={scope:string;version:1;generation:string;revision:number;count:number;digest:string;projections:(string|null)[]}
type Row={scope:string;store:StoreKey;name:string;raw:string}
type PendingBatch={scope:string;id:string;generation:string;raw:string;digest:string}
const dbName='n1-mixed-learning-engine-lab-v2'
const pendingBudget={count:8,textUnits:8*1024*1024}
const batchId=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=512
const scopeCheck=(scope:string)=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid mixed engine scope')
}
const integer=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const order=(a:string,b:string)=>a<b?-1:a>b?1:0
const range=(scope:string)=>IDBKeyRange.bound([scope],[scope,[]],false,true)
function rw(db:IDBDatabase){
  try{return db.transaction(['heads','rows','pending'],'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&!(error instanceof DOMException&&error.name==='NotSupportedError'))throw error
    return db.transaction(['heads','rows','pending'],'readwrite')
  }
}
function transact<T>(tx:IDBTransaction,work:(done:(value:T)=>void,fail:(error:unknown)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    let result:T|undefined,failure:unknown
    const done=(value:T)=>{result=value}
    const fail=(error:unknown)=>{failure=error;try{tx.abort()}catch{}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing mixed transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Mixed transaction aborted'))
    try{work(done,fail)}catch(error){fail(error)}
  })
}
function flatten(scope:string,source:LearningSource):Row[]{
  return source.stores.flatMap(store=>store.rows.map(row=>({scope,store:store.key,...row})))
}
async function makeHead(scope:string,source:LearningSource,revision:number,generation:string){
  const report=validateLearningSource(source)
  const head:Head={scope,version:1,generation,revision,count:report.count,digest:await learningSourceDigest(source),
    projections:source.stores.map(store=>store.projection)}
  return {head,report}
}
async function read(db:IDBDatabase,scope:string){
  scopeCheck(scope)
  const tx=db.transaction(['heads','rows'],'readonly')
  const captured=await transact<{head:Head|null;rows:Row[]}>(tx,done=>{
    const h=tx.objectStore('heads').get(scope),r=tx.objectStore('rows').getAll(range(scope))
    let checks=0
    const finish=()=>{if(++checks===2)done({head:h.result??null,rows:r.result})}
    h.onsuccess=finish;r.onsuccess=finish
  })
  const {head,rows}=captured
  if(head===null){
    if(rows.length)throw Error('Orphan mixed engine rows')
    return null
  }
  if(head.scope!==scope||head.version!==1||!batchId(head.generation)||!integer(head.revision)||!integer(head.count)||
    head.count!==rows.length||!Array.isArray(head.projections)||head.projections.length!==4||
    rows.some(row=>row.scope!==scope||!learningRecordKeys.includes(row.store)))
    throw Error('Invalid mixed engine head')
  const source:LearningSource={version:1,stores:learningRecordKeys.map((key,i)=>({
    key,projection:head.projections[i],rows:[],
  }))}
  const byKey=new Map(source.stores.map(s=>[s.key,s]))
  for(const row of rows)byKey.get(row.store)!.rows.push({name:row.name,raw:row.raw})
  for(const store of source.stores)store.rows.sort((a,b)=>order(a.name,b.name))
  if(await learningSourceDigest(source)!==head.digest)throw Error('Mixed engine checksum mismatch')
  const report=validateLearningSource(source)
  return {head,source,report}
}
async function seed(db:IDBDatabase,scope:string,input:LearningSource,abort=false,archive?:string){
  scopeCheck(scope)
  const source=structuredClone(input),{head}=await makeHead(scope,source,0,crypto.randomUUID()),rows=flatten(scope,source)
  // The migration database alone has an evidence store; bind original
  // portable bytes to the same transaction as the immutable seed.
  const tx=archive===undefined?rw(db):db.transaction(['heads','rows','pending','evidence'],'readwrite'),heads=tx.objectStore('heads'),store=tx.objectStore('rows')
  return transact<Head>(tx,(done,fail)=>{
    const h=heads.get(scope),r=store.count(range(scope)),p=tx.objectStore('pending').count(range(scope))
    const evidence=archive===undefined?undefined:tx.objectStore('evidence')
    const e=evidence?.get(scope)
    let checks=0
    const finish=()=>{
      if(++checks!==(e?4:3))return
      try{
        if(h.result!==undefined||r.result!==0||p.result!==0||e?.result!==undefined)throw Error('Mixed engine scope already exists')
        for(const row of rows)store.add(row)
        heads.add(head)
        if(evidence)evidence.add({scope,generation:head.generation,archive})
        if(abort){fail(Error('Injected mixed seed abort'));return}
        done(head)
      }catch(error){fail(error)}
    }
    h.onsuccess=finish;r.onsuccess=finish;p.onsuccess=finish
    if(e)e.onsuccess=finish
  })
}
async function append(db:IDBDatabase,scope:string,expectedRevision:number,input:MixedIntent[],abort=false,pending?:PendingBatch){
  scopeCheck(scope)
  if(!integer(expectedRevision)||!Array.isArray(input)||!input.length||input.length>128)
    throw Error('Invalid mixed append batch')
  const intents=structuredClone(input),previous=await read(db,scope)
  if(!previous)throw Error('Mixed engine not seeded')
  if(pending&&pending.generation!==previous.head.generation)throw Error('Pending batch belongs to another journal generation')
  const source=structuredClone(previous.source),added:Row[]=[]
  const byKey=new Map(source.stores.map(store=>[store.key,store]))
  const existing=new Map(flatten(scope,source).map(row=>[row.name,row.raw]))
  for(const intent of intents){
    const store=byKey.get(intent?.store)
    const mutation=decodeStorageMutation(intent?.mutation)
    if(!store||!mutation||!mutation.id||mutation.id.length>512)throw Error('Invalid mixed operation')
    const name=storageJournalPrefix(intent.store)+mutation.id,raw=JSON.stringify(mutation)
    if(existing.has(name)){
      if(existing.get(name)!==raw)throw Error('Conflicting mixed operation ID')
      continue
    }
    existing.set(name,raw);store.rows.push({name,raw});added.push({scope,store:intent.store,name,raw})
  }
  // Exact retries of committed IDs may use a stale revision, but a new
  // operation always requires a fresh compare-and-swap boundary.
  if(expectedRevision>previous.head.revision||added.length&&expectedRevision!==previous.head.revision)
    throw Error('Stale mixed engine revision')
  for(const store of source.stores)store.rows.sort((a,b)=>order(a.name,b.name))
  const revision=previous.head.revision+(added.length?1:0)
  if(!integer(revision))throw Error('Mixed engine revision exhausted')
  const {head,report}=await makeHead(scope,source,revision,previous.head.generation)
  const tx=rw(db),heads=tx.objectStore('heads'),rows=tx.objectStore('rows')
  return transact<{head:Head;added:number;records:typeof report.records}>(tx,(done,fail)=>{
    const request=heads.get(scope),pendingStore=tx.objectStore('pending')
    const saved=pending?pendingStore.get([scope,pending.id]):undefined
    let checks=0
    const finish=()=>{
      if(++checks!==(saved?2:1))return
      try{
        if(JSON.stringify(request.result)!==JSON.stringify(previous.head))throw Error('Stale mixed engine revision')
        if(saved&&JSON.stringify(saved.result)!==JSON.stringify(pending))
          throw Error('Pending batch changed before commit')
        for(const row of added)rows.add(row)
        if(added.length)heads.put(head)
        // Journal, head and cleanup share one transaction. Aborting any
        // part retains the original batch and all prior committed rows.
        if(pending)pendingStore.delete([scope,pending.id])
        if(abort){fail(Error('Injected mixed append abort'));return}
        done({head,added:added.length,records:report.records})
      }catch(error){fail(error)}
    }
    request.onsuccess=finish
    if(saved)saved.onsuccess=finish
  })
}

function batchPayload(input:unknown):string{
  if(!Array.isArray(input)||!input.length||input.length>128)throw Error('Invalid pending mixed batch')
  const raw=JSON.stringify(input)
  if(typeof raw!=='string'||raw.length>pendingBudget.textUnits)throw Error('Mixed pending batch exceeds budget')
  const parsed:unknown=JSON.parse(raw)
  if(!Array.isArray(parsed)||parsed.some(intent=>!intent||!learningRecordKeys.includes(intent.store)||
      !decodeStorageMutation(intent.mutation)||!batchId(intent.mutation.id)))
    throw Error('Invalid pending mixed operation')
  return raw
}
function pendingCheck(row:PendingBatch,scope:string,generation:string){
  if(!row||row.scope!==scope||row.generation!==generation||!batchId(row.id)||
    typeof row.raw!=='string'||row.raw.length>pendingBudget.textUnits||typeof row.digest!=='string'||
    !/^[a-f0-9]{64}$/.test(row.digest)||batchPayload(JSON.parse(row.raw))!==row.raw)
    throw Error('Invalid pending mixed batch')
  return row
}
async function pendingDigest(row:Omit<PendingBatch,'digest'>){
  const bytes=new TextEncoder().encode(JSON.stringify([row.scope,row.id,row.generation,row.raw]))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
async function stage(db:IDBDatabase,scope:string,id:string,input:MixedIntent[],abort=false){
  scopeCheck(scope)
  if(!batchId(id))throw Error('Invalid pending batch ID')
  const raw=batchPayload(input)
  const previous=await read(db,scope)
  if(!previous)throw Error('Mixed engine not seeded')
  // Validate the complete batch against a detached current source before
  // accepting durable work. No journal mutation occurs here.
  const source=structuredClone(previous.source)
  for(const intent of JSON.parse(raw) as MixedIntent[]){
    const store=source.stores.find(s=>s.key===intent.store)!
    const name=storageJournalPrefix(intent.store)+intent.mutation.id,text=JSON.stringify(intent.mutation)
    const old=store.rows.find(r=>r.name===name)
    if(old&&old.raw!==text)throw Error('Conflicting mixed operation ID')
    if(!old)store.rows.push({name,raw:text})
  }
  for(const store of source.stores)store.rows.sort((a,b)=>order(a.name,b.name))
  validateLearningSource(source)
  const body={scope,id,generation:previous.head.generation,raw}
  const row:PendingBatch={...body,digest:await pendingDigest(body)}
  const tx=rw(db),heads=tx.objectStore('heads'),pending=tx.objectStore('pending')
  return transact<{alreadyStaged:boolean}>(tx,(done,fail)=>{
    const h=heads.get(scope),items=pending.getAll(range(scope),pendingBudget.count+1)
    let checks=0
    const finish=()=>{
      if(++checks!==2)return
      try{
        if(JSON.stringify(h.result)!==JSON.stringify(previous.head))throw Error('Stale mixed engine revision')
        const all:PendingBatch[]=items.result
        all.forEach(item=>pendingCheck(item,scope,row.generation))
        const old=all.find(item=>item.id===id)
        if(old){
          if(old.raw!==raw||old.digest!==row.digest)throw Error('Conflicting pending batch ID')
          done({alreadyStaged:true});return
        }
        if(all.length>=pendingBudget.count||all.reduce((n,item)=>n+item.raw.length,raw.length)>pendingBudget.textUnits)
          throw Error('Mixed pending capacity exceeded')
        pending.add(row)
        if(abort){fail(Error('Injected mixed stage abort'));return}
        done({alreadyStaged:false})
      }catch(error){fail(error)}
    }
    h.onsuccess=finish;items.onsuccess=finish
  })
}
async function listPending(db:IDBDatabase,scope:string){
  scopeCheck(scope)
  const tx=db.transaction(['heads','pending'],'readonly')
  const batches=await transact<PendingBatch[]>(tx,(done,fail)=>{
    const head=tx.objectStore('heads').get(scope),items=tx.objectStore('pending').getAll(range(scope),pendingBudget.count+1)
    let checks=0
    const finish=()=>{
      if(++checks!==2)return
      try{
        const rows:PendingBatch[]=items.result
        if(!head.result&&rows.length)throw Error('Orphan mixed pending batches')
        if(rows.length>pendingBudget.count||rows.reduce((n,row)=>n+row.raw.length,0)>pendingBudget.textUnits)
          throw Error('Mixed pending capacity exceeded')
        done(rows.map(row=>pendingCheck(row,scope,head.result.generation)))
      }catch(error){fail(error)}
    }
    head.onsuccess=finish;items.onsuccess=finish
  })
  for(const batch of batches)if(await pendingDigest(batch)!==batch.digest)throw Error('Mixed pending checksum mismatch')
  return batches
}
async function deliver(db:IDBDatabase,scope:string,id:string,revision:number,abort=false){
  if(!batchId(id))throw Error('Invalid pending batch ID')
  const row=(await listPending(db,scope)).find(item=>item.id===id)
  if(!row)return null
  // Caller supplies a freshly observed revision; never reconstruct the
  // pending operation or recapture its originally observed before lists.
  return append(db,scope,revision,JSON.parse(row.raw) as MixedIntent[],abort,row)
}

async function openMixedDb(databaseName:string,withEvidence=false){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open(databaseName,1);let blocked=false
    r.onupgradeneeded=()=>{
      r.result.createObjectStore('heads',{keyPath:'scope'})
      r.result.createObjectStore('rows',{keyPath:['scope','store','name']})
      r.result.createObjectStore('pending',{keyPath:['scope','id']})
      if(withEvidence)r.result.createObjectStore('evidence',{keyPath:'scope'})
    }
    r.onblocked=()=>{blocked=true;reject(Error('Mixed engine open blocked'))}
    r.onerror=()=>reject(r.error??Error('Mixed engine open failed'))
    r.onsuccess=()=>{
      if(blocked){r.result.close();return}
      r.result.onversionchange=()=>r.result.close()
      resolve(r.result)
    }
  })
}
export async function openMixedLearningEngine(){
  const db=await openMixedDb(dbName)
  return {close:()=>db.close(),read:(scope:string)=>read(db,scope),
    seed:(scope:string,source:LearningSource,abort=false)=>seed(db,scope,source,abort),
    append:(scope:string,expectedRevision:number,intents:MixedIntent[],abort=false)=>
      append(db,scope,expectedRevision,intents,abort),
    stage:(scope:string,id:string,intents:MixedIntent[],abort=false)=>stage(db,scope,id,intents,abort),
    pending:(scope:string)=>listPending(db,scope),
    deliver:(scope:string,id:string,revision:number,abort=false)=>deliver(db,scope,id,revision,abort)}
}


// Opt-in production shadow preview uses a dedicated disposable database.
// It never exposes append/stage/deliver or deletion of the real journal.
export const mixedPreviewDatabase='n1-learning-shadow-preview-v1'
export async function openMixedLearningPreview(){
  const db=await openMixedDb(mixedPreviewDatabase)
  const scope='lab-preview'
  return {
    close:()=>db.close(),
    seed:(source:LearningSource)=>seed(db,scope,source),
    read:()=>read(db,scope),
    clear:()=>{
      const tx=rw(db)
      return transact<boolean>(tx,(done)=>{
        // Only this dedicated preview database is ever cleared. No
        // production or lab engine connection can reach this closure.
        for(const name of ['heads','rows','pending'])tx.objectStore(name).clear()
        done(true)
      })
    },
  }
}


// Dedicated migration candidate. This is deliberately NOT the preview DB,
// old journal, or an active writer. Only one frozen candidate may exist.
export const mixedMigrationDatabase='n1-learning-migration-candidate-v1'
export async function openMixedLearningMigration(){
  const db=await openMixedDb(mixedMigrationDatabase,true)
  const scope='lab-migration-candidate'
  return {
    close:()=>db.close(),
    seed:(source:LearningSource,archive:string,abort=false)=>seed(db,scope,source,abort,archive),
    async inspect(){
      const saved=await read(db,scope)
      const tx=db.transaction('evidence','readonly')
      const evidence=await transact<{scope:string;generation:string;archive:string}|null>(tx,done=>{
        const request=tx.objectStore('evidence').get(scope)
        request.onsuccess=()=>done(request.result??null)
      })
      if((saved===null)!==(evidence===null)||saved&&evidence&&
          (evidence.scope!==scope||evidence.generation!==saved.head.generation||typeof evidence.archive!=='string'))
        throw Error('Migration evidence does not match the frozen candidate')
      return {saved,evidence}
    },
    clear:()=>{
      const tx=db.transaction(['heads','rows','pending','evidence'],'readwrite')
      return transact<boolean>(tx,done=>{
        for(const name of ['heads','rows','pending','evidence'])tx.objectStore(name).clear()
        done(true)
      })
    },
  }
}
