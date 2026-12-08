// EXPERIMENT ONLY. Coordinate cooperating writers without pretending that
// Web Locks can fence an older, unaware localStorage writer.
import { captureLearningSource,validateLearningSource,learningSourceDigest,type LearningSource,type StoreKey } from './learning-cutover-admission.ts'
import { storageJournalPrefix,decodeStorageMutation,type StorageMutation } from '../../src/lib/storageMerge.ts'
import { learningRecordKeys } from '../../src/lib/progressBackup.ts'
import type { StorageLike } from '../../src/lib/sharedStorage.ts'

export const coordinationLock='n1-learning-writer-coordination-lab-v1'
type LockManagerLike={request<T>(name:string,options:{mode:'exclusive'},work:()=>Promise<T>):Promise<T>}
type RawStorage=Pick<StorageLike,'length'|'key'|'getItem'|'setItem'>
export type WriterIntent={store:StoreKey;mutation:StorageMutation}
type Plan={version:1;source:LearningSource;digest:string;intent:WriterIntent}
const exact=(a:LearningSource,b:LearningSource)=>JSON.stringify(a)===JSON.stringify(b)
const nameOrder=(a:string,b:string)=>a<b?-1:a>b?1:0
function normalize(intent:WriterIntent):WriterIntent{
  if(!intent||!learningRecordKeys.includes(intent.store))throw Error('Unknown learning store')
  const mutation=decodeStorageMutation(JSON.parse(JSON.stringify(intent.mutation)))
  if(!mutation||!mutation.id||mutation.id.length>512||!Number.isSafeInteger(mutation.clock))
    throw Error('Invalid coordinated operation')
  return {store:intent.store,mutation}
}
function candidate(source:LearningSource,intent:WriterIntent){
  const next=structuredClone(source),store=next.stores.find(s=>s.key===intent.store)!
  const name=storageJournalPrefix(intent.store)+intent.mutation.id,raw=JSON.stringify(intent.mutation)
  const existing=store.rows.find(r=>r.name===name)
  if(existing&&existing.raw!==raw)throw Error('Conflicting legacy operation ID')
  if(!existing){
    store.rows.push({name,raw})
    store.rows.sort((a,b)=>nameOrder(a.name,b.name))
  }
  validateLearningSource(next)
  return {next,name,raw,existing:!!existing}
}
export async function prepareWriter(storage:RawStorage,intent:WriterIntent):Promise<Plan>{
  const frozen=normalize(intent),source=captureLearningSource(storage)
  validateLearningSource(source)
  candidate(source,frozen)
  return {version:1,source,digest:await learningSourceDigest(source),intent:frozen}
}
// Cross-context localStorage visibility can lag even under Web Locks.
// Record a cooperating writer's immutable claim and acknowledgement in
// IndexedDB; never reissue an acknowledged but temporarily invisible row.
type Receipt={name:string;raw:string;state:'pending'|'acknowledged'}
const receiptDb='n1-writer-receipts-lab-v1'
async function openReceipts(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const r=indexedDB.open(receiptDb,1);let blocked=false
    r.onupgradeneeded=()=>r.result.createObjectStore('receipts',{keyPath:'name'})
    r.onblocked=()=>{blocked=true;reject(Error('Writer receipt database blocked'))}
    r.onerror=()=>reject(r.error??Error('Writer receipt database unavailable'))
    r.onsuccess=()=>{
      if(blocked){r.result.close();return}
      r.result.onversionchange=()=>r.result.close()
      resolve(r.result)
    }
  })
}
async function receipt(name:string,raw:string,acknowledge=false){
  const db=await openReceipts()
  try{
    return await new Promise<Receipt>((resolve,reject)=>{
      let tx:IDBTransaction
      try{tx=db.transaction('receipts','readwrite',{durability:'strict'})}
      catch(error){
        if(!(error instanceof TypeError)&&!(error instanceof DOMException&&error.name==='NotSupportedError')){reject(error);return}
        tx=db.transaction('receipts','readwrite')
      }
      const store=tx.objectStore('receipts'),request=store.get(name)
      let result:Receipt|undefined,failure:unknown
      const fail=(error:unknown)=>{failure=error;try{tx.abort()}catch{}}
      tx.oncomplete=()=>result?resolve(result):reject(Error('Missing writer receipt'))
      tx.onabort=()=>reject(failure??tx.error??Error('Writer receipt transaction aborted'))
      request.onsuccess=()=>{
        try{
          const old:Receipt|undefined=request.result
          if(old&&(old.name!==name||old.raw!==raw||!['pending','acknowledged'].includes(old.state)))
            throw Error('Conflicting durable writer receipt')
          result={name,raw,state:acknowledge||old?.state==='acknowledged'?'acknowledged':'pending'}
          if(!old)store.add(result)
          else if(old.state!==result.state)store.put(result)
        }catch(error){fail(error)}
      }
    })
  }finally{db.close()}
}

export async function commitWriter(storage:RawStorage,plan:Plan,locks:LockManagerLike|undefined){
  if(!locks||typeof locks.request!=='function')throw Error('Cooperating writer lock unavailable')
  const frozen=structuredClone(plan)
  if(frozen.version!==1||await learningSourceDigest(frozen.source)!==frozen.digest)
    throw Error('Writer plan checksum mismatch')
  validateLearningSource(frozen.source)
  const intent=normalize(frozen.intent),planned=candidate(frozen.source,intent)
  return locks.request(coordinationLock,{mode:'exclusive'},async()=>{
    const before=captureLearningSource(storage)
    validateLearningSource(before)
    // A peer might already have committed our exact immutable journal ID.
    // Verify against the actual current source, not merely the old plan.
    const live=candidate(before,intent)
    if(live.existing){
      await receipt(live.name,live.raw,true)
      return {status:'already-committed' as const,authority:'legacy' as const,activationAllowed:false as const}
    }
    if(!exact(before,frozen.source))throw Error('Stale writer plan; recapture without changing operation ID')
    const claimed=await receipt(live.name,live.raw)
    if(claimed.state==='acknowledged')
      throw Error('Acknowledged writer row not visible; refresh required')
    // The async durable claim created a new interleaving boundary.
    if(!exact(captureLearningSource(storage),before))throw Error('Stale writer plan after durable claim; recapture without changing operation ID')
    // No await between checking the current key and its append. This is
    // still not an atomic CAS against unaware contexts; unique IDs and a
    // post-write byte check detect observed contention, never guarantee
    // protection against arbitrary external mutation.
    if(storage.getItem(planned.name)!==null)throw Error('Writer key changed before append')
    storage.setItem(planned.name,planned.raw)
    if(storage.getItem(planned.name)!==planned.raw)throw Error('Ambiguous legacy acknowledgement; retain original ID')
    await receipt(planned.name,planned.raw,true)
    let status:'committed'|'committed-source-advanced'='committed-source-advanced'
    try{if(exact(captureLearningSource(storage),planned.next))status='committed'}catch{}
    return {status,authority:'legacy' as const,activationAllowed:false as const}
  })
}
