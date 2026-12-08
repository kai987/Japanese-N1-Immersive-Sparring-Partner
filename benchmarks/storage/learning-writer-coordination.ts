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
    if(live.existing)return {status:'already-committed' as const,authority:'legacy' as const,activationAllowed:false as const}
    if(!exact(before,frozen.source))throw Error('Stale writer plan; recapture without changing operation ID')
    // No await between checking the current key and its append. This is
    // still not an atomic CAS against unaware contexts; unique IDs and a
    // post-write byte check detect observed contention, never guarantee
    // protection against arbitrary external mutation.
    if(storage.getItem(planned.name)!==null)throw Error('Writer key changed before append')
    storage.setItem(planned.name,planned.raw)
    if(storage.getItem(planned.name)!==planned.raw)throw Error('Ambiguous legacy acknowledgement; retain original ID')
    let status:'committed'|'committed-source-advanced'='committed-source-advanced'
    try{if(exact(captureLearningSource(storage),planned.next))status='committed'}catch{}
    return {status,authority:'legacy' as const,activationAllowed:false as const}
  })
}
