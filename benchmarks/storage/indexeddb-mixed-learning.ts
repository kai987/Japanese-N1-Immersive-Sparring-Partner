// EXPERIMENT ONLY. Four-store journal engine on an isolated IndexedDB.
// Preserve exact v1 operations and the immutable captured base. No legacy
// writer redirection, source deletion or production activation.
import { validateLearningSource,learningSourceDigest,type LearningSource,type StoreKey } from './learning-cutover-admission.ts'
import { storageJournalPrefix,decodeStorageMutation,type StorageMutation } from '../../src/lib/storageMerge.ts'
import { learningRecordKeys } from '../../src/lib/progressBackup.ts'

export type MixedIntent={store:StoreKey;mutation:StorageMutation}
type Head={scope:string;version:1;revision:number;count:number;digest:string;projections:(string|null)[]}
type Row={scope:string;store:StoreKey;name:string;raw:string}
const dbName='n1-mixed-learning-engine-lab-v1'
const scopeCheck=(scope:string)=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid mixed engine scope')
}
const integer=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const order=(a:string,b:string)=>a<b?-1:a>b?1:0
const range=(scope:string)=>IDBKeyRange.bound([scope],[scope,[]],false,true)
function rw(db:IDBDatabase){
  try{return db.transaction(['heads','rows'],'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&!(error instanceof DOMException&&error.name==='NotSupportedError'))throw error
    return db.transaction(['heads','rows'],'readwrite')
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
async function makeHead(scope:string,source:LearningSource,revision:number){
  const report=validateLearningSource(source)
  const head:Head={scope,version:1,revision,count:report.count,digest:await learningSourceDigest(source),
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
  if(head.scope!==scope||head.version!==1||!integer(head.revision)||!integer(head.count)||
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
async function seed(db:IDBDatabase,scope:string,input:LearningSource,abort=false){
  scopeCheck(scope)
  const source=structuredClone(input),{head}=await makeHead(scope,source,0),rows=flatten(scope,source)
  const tx=rw(db),heads=tx.objectStore('heads'),store=tx.objectStore('rows')
  return transact<Head>(tx,(done,fail)=>{
    const h=heads.get(scope),r=store.count(range(scope))
    let checks=0
    const finish=()=>{
      if(++checks!==2)return
      try{
        if(h.result!==undefined||r.result!==0)throw Error('Mixed engine scope already exists')
        for(const row of rows)store.add(row)
        heads.add(head)
        if(abort){fail(Error('Injected mixed seed abort'));return}
        done(head)
      }catch(error){fail(error)}
    }
    h.onsuccess=finish;r.onsuccess=finish
  })
}
async function append(db:IDBDatabase,scope:string,expectedRevision:number,input:MixedIntent[],abort=false){
  scopeCheck(scope)
  if(!integer(expectedRevision)||!Array.isArray(input)||!input.length||input.length>128)
    throw Error('Invalid mixed append batch')
  const intents=structuredClone(input),previous=await read(db,scope)
  if(!previous)throw Error('Mixed engine not seeded')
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
  const {head,report}=await makeHead(scope,source,revision)
  const tx=rw(db),heads=tx.objectStore('heads'),rows=tx.objectStore('rows')
  return transact<{head:Head;added:number;records:typeof report.records}>(tx,(done,fail)=>{
    const request=heads.get(scope)
    request.onsuccess=()=>{
      try{
        if(JSON.stringify(request.result)!==JSON.stringify(previous.head))throw Error('Stale mixed engine revision')
        for(const row of added)rows.add(row)
        if(added.length)heads.put(head)
        if(abort){fail(Error('Injected mixed append abort'));return}
        done({head,added:added.length,records:report.records})
      }catch(error){fail(error)}
    }
  })
}
export async function openMixedLearningEngine(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open(dbName,1);let blocked=false
    r.onupgradeneeded=()=>{
      r.result.createObjectStore('heads',{keyPath:'scope'})
      r.result.createObjectStore('rows',{keyPath:['scope','store','name']})
    }
    r.onblocked=()=>{blocked=true;reject(Error('Mixed engine open blocked'))}
    r.onerror=()=>reject(r.error??Error('Mixed engine open failed'))
    r.onsuccess=()=>{
      if(blocked){r.result.close();return}
      r.result.onversionchange=()=>r.result.close()
      resolve(r.result)
    }
  })
  return {close:()=>db.close(),read:(scope:string)=>read(db,scope),
    seed:(scope:string,source:LearningSource,abort=false)=>seed(db,scope,source,abort),
    append:(scope:string,expectedRevision:number,intents:MixedIntent[],abort=false)=>
      append(db,scope,expectedRevision,intents,abort)}
}
