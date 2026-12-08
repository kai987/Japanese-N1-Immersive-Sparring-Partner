// Local portable evidence archive, distinct from the existing 2 MiB
// decoded v1 merge backup. Raw bytes and observed enumeration order are
// retained even for malformed rows. Only a clean admitted source can
// become a migration candidate; an archive never authorizes activation.
import { learningRecordKeys } from './progressBackup.ts'
import { pendingStoragePayloads,type StorageLike } from './sharedStorage.ts'
import { decodeStorageMutation,storageJournalPrefix } from './storageMerge.ts'
import { validateLearningSource,type LearningSource,type StoreKey } from '../../benchmarks/storage/learning-cutover-admission.ts'

const format='n1-learning-full-archive'
export const fullArchiveLimits={rows:100000,pending:1024,textUnits:32*1024*1024,payloadBytes:64*1024*1024,archiveBytes:96*1024*1024} as const
type ArchiveStore={key:StoreKey;projection:string|null;rows:{name:string;raw:string}[];pending:string[]}
export type FullLearningArchive={capturedAt:string;stores:ArchiveStore[]}
type SourceStorage=Pick<StorageLike,'length'|'key'|'getItem'>
type PendingReader=(key:StoreKey)=>string[]
const exact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>
  !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
const order=(a:string,b:string)=>a<b?-1:a>b?1:0
const timestamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v
const utf8=new TextEncoder()

/** Bounded before allocating a UTF-8 buffer, including lone surrogates. */
function byteLength(text:unknown,limit:number,label:string){
  if(typeof text!=='string'||text.length>limit)throw Error(label+' size budget exceeded')
  let bytes=0
  for(let i=0;i<text.length;i++){
    const ch=text.charCodeAt(i)
    if(ch<0x80)bytes++
    else if(ch<0x800)bytes+=2
    else if(ch>=0xd800&&ch<=0xdbff&&i+1<text.length&&text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff){
      bytes+=4;i++
    }else bytes+=3
    if(bytes>limit)throw Error(label+' size budget exceeded')
  }
  return bytes
}
async function checksum(text:string){
  byteLength(text,fullArchiveLimits.payloadBytes,'Full backup payload')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(text))),b=>b.toString(16).padStart(2,'0')).join('')
}

/** Evidence validation checks the envelope and identities, NOT replay.
 * A malformed JSON projection/row remains a recoverable raw string. */
function validateEvidence(input:unknown):FullLearningArchive{
  if(!exact(input,['capturedAt','stores'])||!timestamp(input.capturedAt)||!Array.isArray(input.stores)||input.stores.length!==learningRecordKeys.length)
    throw Error('Invalid full learning backup schema')
  let rows=0,pending=0,units=0
  for(const [i,store] of input.stores.entries()){
    if(!exact(store,['key','projection','rows','pending'])||store.key!==learningRecordKeys[i]||
      (store.projection!==null&&typeof store.projection!=='string')||!Array.isArray(store.rows)||!Array.isArray(store.pending))
      throw Error('Invalid full backup store')
    units+=(store.projection as string|null)?.length??0
    const names=new Set<string>(),prefix=storageJournalPrefix(learningRecordKeys[i])
    for(const row of store.rows){
      if(!exact(row,['name','raw'])||typeof row.name!=='string'||!row.name.startsWith(prefix)||
        typeof row.raw!=='string'||names.has(row.name))throw Error('Invalid full backup row identity')
      names.add(row.name);units+=row.name.length+row.raw.length
      if(++rows>fullArchiveLimits.rows||units>fullArchiveLimits.textUnits)throw Error('Full backup row budget exceeded')
    }
    for(const raw of store.pending){
      if(typeof raw!=='string')throw Error('Invalid full backup pending evidence')
      units+=raw.length
      if(++pending>fullArchiveLimits.pending||units>fullArchiveLimits.textUnits)throw Error('Full backup pending budget exceeded')
    }
    if(units>fullArchiveLimits.textUnits)throw Error('Full backup text budget exceeded')
  }
  return input as unknown as FullLearningArchive
}

/** Synchronous double observation of this window's raw durable bytes and
 * pending journal payloads. No writes, refresh, or instantiation of stores.
 * A sampled match is not a cross-tab lock or a proof of quiescence. */
export function captureFullLearningArchive(storage:SourceStorage,pendingFor:PendingReader=()=>[],now=new Date()):FullLearningArchive{
  const capturedAt=now.toISOString()
  function capture(){
    const stores:ArchiveStore[]=learningRecordKeys.map(key=>({key,projection:storage.getItem(key),rows:[],pending:pendingFor(key).slice()}))
    const prefixes=stores.map(store=>storageJournalPrefix(store.key))
    let count=0,units=stores.reduce((n,s)=>n+(s.projection?.length??0)+s.pending.reduce((m,p)=>m+p.length,0),0)
    if(units>fullArchiveLimits.textUnits)throw Error('Full backup capture budget exceeded')
    for(let i=0,n=storage.length;i<n;i++){
      const name=storage.key(i)
      if(name===null)throw Error('Learning source changed during full backup')
      const index=prefixes.findIndex(prefix=>name.startsWith(prefix))
      if(index<0)continue
      const raw=storage.getItem(name)
      if(raw===null)throw Error('Learning source changed during full backup')
      units+=name.length+raw.length
      if(++count>fullArchiveLimits.rows||units>fullArchiveLimits.textUnits)throw Error('Full backup capture budget exceeded')
      stores[index].rows.push({name,raw})
    }
    return validateEvidence({capturedAt,stores})
  }
  const first=capture(),second=capture()
  if(JSON.stringify(first)!==JSON.stringify(second))throw Error('Learning source changed during full backup')
  return second
}
export function captureBrowserFullLearningArchive(now=new Date()){
  return captureFullLearningArchive(window.localStorage,pendingStoragePayloads,now)
}
export async function encodeFullLearningArchive(input:unknown):Promise<string>{
  // Serialize detached evidence before the first asynchronous boundary.
  const payload=JSON.stringify(validateEvidence(input))
  const sha256=await checksum(payload)
  const archive=JSON.stringify({format,version:1,payload,sha256})
  byteLength(archive,fullArchiveLimits.archiveBytes,'Full backup archive')
  return archive
}
export async function decodeFullLearningArchive(text:unknown):Promise<FullLearningArchive>{
  byteLength(text,fullArchiveLimits.archiveBytes,'Full backup archive')
  const envelope:unknown=JSON.parse(text as string)
  if(!exact(envelope,['format','version','payload','sha256'])||envelope.format!==format||envelope.version!==1||
    typeof envelope.payload!=='string'||typeof envelope.sha256!=='string'||!/^[a-f0-9]{64}$/.test(envelope.sha256))
    throw Error('Unsupported full learning backup format')
  if(await checksum(envelope.payload)!==envelope.sha256)throw Error('Full learning backup checksum mismatch')
  return validateEvidence(JSON.parse(envelope.payload))
}
export function summarizeFullLearningArchive(input:FullLearningArchive){
  const evidence=validateEvidence(input)
  return {rows:evidence.stores.reduce((n,s)=>n+s.rows.length,0),pending:evidence.stores.reduce((n,s)=>n+s.pending.length,0),
    stores:evidence.stores.length,capturedAt:evidence.capturedAt}
}

/** Convert only clean, strictly ordered legacy evidence to a candidate.
 * Retain pending IDs and bytes exactly; duplicate lost-acknowledgement
 * evidence must be identical, never silently overwritten or counted twice.
 * The original unsorted archive remains independently available. */
export function admitFullLearningArchive(input:FullLearningArchive){
  const evidence=validateEvidence(input)
  const durable:LearningSource={version:1,stores:evidence.stores.map(s=>({key:s.key,projection:s.projection,
    rows:s.rows.map(row=>({...row})).sort((a,b)=>order(a.name,b.name))}))}
  // Even if pending operations could mask corrupt durable state, do not
  // accept a source that fails the existing production compatibility gate.
  validateLearningSource(durable)
  const source=structuredClone(durable)
  for(const [i,store] of source.stores.entries()){
    const seen=new Map(store.rows.map(row=>[row.name,row.raw]))
    for(const raw of evidence.stores[i].pending){
      let mutation
      try{mutation=decodeStorageMutation(JSON.parse(raw))}catch{throw Error('Malformed pending learning operation')}
      if(!mutation||!mutation.id)throw Error('Malformed pending learning operation')
      const name=storageJournalPrefix(store.key)+mutation.id
      if(seen.has(name)){
        if(seen.get(name)!==raw)throw Error('Conflicting pending learning operation ID')
      }else{
        seen.set(name,raw);store.rows.push({name,raw})
      }
    }
    store.rows.sort((a,b)=>order(a.name,b.name))
  }
  const report=validateLearningSource(source)
  return {source,report,activationAllowed:false as const,authority:'legacy' as const}
}
