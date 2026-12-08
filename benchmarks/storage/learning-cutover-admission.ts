// EXPERIMENT ONLY. Admission for all four production storage schemas.
// Legacy remains authoritative. No production import or writer switch.
import { decodeCompleted,decodeProgress,decodeTheme,initialProgress,isDate,isRecord,type Decoded } from '../../src/lib/progress.ts'
import { decodeLiveProgress,initialLiveProgress } from '../../src/lib/liveReactions.ts'
import { SharedStorage,type StorageLike } from '../../src/lib/sharedStorage.ts'
import { applyStorageMutations,decodeStorageMutation,stableValue,storageJournalPrefix,type StorageChange,type StorageMutation } from '../../src/lib/storageMerge.ts'
import { learningRecordKeys,createProgressBackup,serializeProgressBackup,parseProgressBackup,type LearningRecords } from '../../src/lib/progressBackup.ts'

export type StoreKey=typeof learningRecordKeys[number]
export type RawStore={key:StoreKey;projection:string|null;rows:{name:string;raw:string}[]}
export type LearningSource={version:1;stores:RawStore[]}
export const sourceLimits={rows:100000,textUnits:32*1024*1024} as const
const own=(v:object,k:string)=>Object.hasOwn(v,k)
const shape=(v:unknown,keys:string[]):v is Record<string,unknown>=>isRecord(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>own(v,k))
const safe=(key:unknown):key is string=>typeof key==='string'&&!!key&&!own(Object.prototype,key)&&key!=='prototype'
const status=(v:unknown)=>v==='new'||v==='review'||v==='mastered'
const answer=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<4
const attempt=(v:unknown)=>isRecord(v)&&answer(v.answer)&&
  (v.at===null||typeof v.at==='string'&&Number.isFinite(Date.parse(v.at)))
const compare=(a:StorageMutation,b:StorageMutation)=>a.clock-b.clock||a.id.localeCompare(b.id)
const nameOrder=(a:string,b:string)=>a<b?-1:a>b?1:0

// Capture only application learning keys. Stable ordering is safe ONLY
// after validation proves strict canonical mutation order in every store.
export function captureLearningSource(storage:Pick<StorageLike,'length'|'key'|'getItem'>):LearningSource{
  const capture=()=>{
    const stores:RawStore[]=learningRecordKeys.map(key=>({key,projection:storage.getItem(key),rows:[]}))
    const prefixes=stores.map(store=>storageJournalPrefix(store.key))
    let units=stores.reduce((n,store)=>n+(store.projection?.length??0),0),count=0
    if(units>sourceLimits.textUnits)throw Error('Learning source exceeds text budget')
    const names=new Set<string>()
    for(let i=0,n=storage.length;i<n;i++){
      const name=storage.key(i)
      if(!name)continue
      const index=prefixes.findIndex(prefix=>name.startsWith(prefix))
      if(index<0)continue
      const raw=storage.getItem(name)
      if(raw===null||names.has(name))throw Error('Learning source changed during capture')
      names.add(name)
      units+=name.length+raw.length
      if(++count>sourceLimits.rows||units>sourceLimits.textUnits)throw Error('Learning source exceeds capture budget')
      stores[index].rows.push({name,raw})
    }
    for(const store of stores)store.rows.sort((a,b)=>nameOrder(a.name,b.name))
    return {version:1 as const,stores}
  }
  const first=capture(),second=capture()
  if(JSON.stringify(first)!==JSON.stringify(second))throw Error('Learning source changed during capture')
  return second
}

export function supportsLearningChange(key:StoreKey,c:StorageChange){
  const p=c.path
  if(!p.every(safe))return false
  if(key==='n1-theme')return p.length===0&&c.kind==='set'&&(c.value==='light'||c.value==='dark')
  if(key==='n1-completed-lessons')return p.length===1&&isDate(p[0])&&
    (c.kind==='remove'||c.kind==='set'&&typeof c.value==='boolean')
  if(key==='n1-live-reactions-progress-v1')return p.length===2&&p[0]==='groups'&&
    (c.kind==='remove'||c.kind==='set'&&status(c.value))
  if(p.length===1&&p[0]==='studyDates')return c.kind==='members'&&
    !!c.add&&!!c.remove&&c.add.every(isDate)&&c.remove.every(isDate)
  if(p.length!==2)return false
  if(p[0]==='vocab'||p[0]==='grammar')return c.kind==='remove'||c.kind==='set'&&status(c.value)
  if(p[0]==='readingAnswers')return c.kind==='remove'||c.kind==='set'&&answer(c.value)
  return p[0]==='readingAttempts'&&c.kind==='attempts'&&!!c.before&&!!c.add&&
    c.before.every(attempt)&&c.add.every(attempt)
}
function decodeStore<T>(store:RawStore,initial:T,decode:(value:unknown)=>Decoded<T>):T{
  const base=store.projection===null?structuredClone(initial):decode(JSON.parse(store.projection))
  const parsed=store.projection===null?{value:base as T,recovered:false}:base as Decoded<T>
  if(parsed.recovered)throw Error('Legacy projection requires recovery review: '+store.key)
  const rows:StorageMutation[]=[],ids=new Set<string>()
  const prefix=storageJournalPrefix(store.key)
  for(const row of store.rows){
    let mutation:StorageMutation|null
    try{mutation=decodeStorageMutation(JSON.parse(row.raw))}catch{throw Error('Malformed learning journal')}
    if(!mutation||!mutation.id||row.name!==prefix+mutation.id||ids.has(mutation.id))
      throw Error('Malformed or aliased learning journal')
    if(!mutation.changes.every(c=>supportsLearningChange(store.key,c)))throw Error('Unsupported mixed learning operation: '+store.key)
    // Check each clean operation independently so a later operation cannot
    // hide an invalid one. Context-dependent operations are not admitted.
    if(decode(applyStorageMutations(initial,[mutation])).recovered)
      throw Error('Learning journal operation requires recovery review')
    ids.add(mutation.id);rows.push(mutation)
  }
  rows.sort(compare)
  if(rows.some((row,i)=>i>0&&compare(rows[i-1],row)>=0))throw Error('Ambiguous learning journal order')
  const candidate=decode(applyStorageMutations(parsed.value,rows))
  if(candidate.recovered)throw Error('Mixed replay requires recovery review')
  const values=new Map(store.rows.map(row=>[row.name,row.raw]))
  if(store.projection!==null)values.set(store.key,store.projection)
  const keys=[...values.keys()]
  const readOnly:StorageLike={get length(){return keys.length},key:i=>keys[i]??null,
    getItem:key=>values.get(key)??null,setItem(){throw Error('Read-only admission adapter')}}
  const reference=new SharedStorage(store.key,initial,decode,()=>readOnly,true,false).getSnapshot()
  if(reference.failed||reference.recovered||stableValue(reference.value)!==stableValue(candidate.value))
    throw Error('Production SharedStorage parity failed: '+store.key)
  return candidate.value
}
export function validateLearningSource(input:unknown){
  if(!shape(input,['version','stores'])||input.version!==1||!Array.isArray(input.stores)||
    input.stores.length!==learningRecordKeys.length)throw Error('Invalid learning source schema')
  let units=0,count=0
  for(const [i,store] of input.stores.entries()){
    if(!shape(store,['key','projection','rows'])||store.key!==learningRecordKeys[i]||
      (store.projection!==null&&typeof store.projection!=='string')||!Array.isArray(store.rows))
      throw Error('Invalid learning source store')
    units+=(store.projection as string|null)?.length??0
    let previous:string|undefined
    for(const row of store.rows){
      if(!shape(row,['name','raw'])||typeof row.name!=='string'||typeof row.raw!=='string'||
        !row.name.startsWith(storageJournalPrefix(learningRecordKeys[i]))||previous!==undefined&&nameOrder(previous,row.name)>=0)
        throw Error('Invalid learning source row')
      previous=row.name;units+=row.name.length+row.raw.length;count++
      if(count>sourceLimits.rows||units>sourceLimits.textUnits)throw Error('Learning source exceeds validation budget')
    }
    if(units>sourceLimits.textUnits)throw Error('Learning source exceeds validation budget')
  }
  const source=input as unknown as LearningSource
  const records:LearningRecords={
    'n1-progress':decodeStore(source.stores[0],initialProgress,decodeProgress),
    'n1-completed-lessons':decodeStore(source.stores[1],{} as Record<string,boolean>,decodeCompleted),
    'n1-theme':decodeStore(source.stores[2],'light' as 'light'|'dark',decodeTheme),
    'n1-live-reactions-progress-v1':decodeStore(source.stores[3],initialLiveProgress,decodeLiveProgress),
  }
  const backup=serializeProgressBackup(createProgressBackup(records,new Date('2026-12-08T00:00:00Z')))
  if(backup.importable&&stableValue(parseProgressBackup(backup.text).records)!==stableValue(records))
    throw Error('Existing backup parity failed')
  // A matching snapshot cannot fence old or suspended writers, prove
  // all in-memory pending operations were flushed, or authorize cutover.
  return {records,count,units,backupImportable:backup.importable,
    activationAllowed:false as const,authority:'legacy' as const}
}
export async function learningSourceDigest(source:LearningSource){
  const bytes=new TextEncoder().encode(JSON.stringify(source))
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
