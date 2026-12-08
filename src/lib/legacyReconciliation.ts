// Read-only reconciliation of old v1 localStorage writers into an
// event-v2 compact journal. Never fence or mutate an unaware old page.
import {validateLearningSource,type LearningSource} from '../../benchmarks/storage/learning-cutover-admission.ts'
import {stableValue,stableAttemptValue,decodeStorageMutation,storageJournalPrefix} from './storageMerge.ts'
import type {MixedOperation} from './compactMixedJournal.ts'
import type {LearningRecords} from './progressBackup.ts'

export type LegacyFrontier={version:1;baseProjections:(string|null)[];anchorNames:string[];anchorClock:number;source:LearningSource}
function projections(source:LearningSource){return source.stores.map(store=>store.projection)}
function withProjections(source:LearningSource,base:(string|null)[]):LearningSource{
  return {version:1,stores:source.stores.map((store,i)=>({...store,projection:base[i]}))}
}
function projectionOnly(source:LearningSource):LearningSource{
  return {version:1,stores:source.stores.map(store=>({...store,rows:[]}))}
}
export function anchorLegacySource(input:LearningSource):{base:LearningRecords;frontier:LegacyFrontier}{
  const source=structuredClone(input),base=validateLearningSource(source).records
  // All previously acknowledged legacy histories are frozen into the
  // initial projection. Historic IDs remain evidence, not new events.
  const anchorNames=source.stores.flatMap(store=>store.rows.map(row=>row.name))
  let anchorClock=0
  for(const store of source.stores)for(const row of store.rows){
    const mutation=decodeStorageMutation(JSON.parse(row.raw))
    if(!mutation)throw Error('Invalid anchored legacy operation')
    anchorClock=Math.max(anchorClock,mutation.clock)
  }
  return {base,frontier:{version:1,baseProjections:projections(source),anchorNames,anchorClock,source}}
}
export function assertNewEventOperations(frontier:LegacyFrontier,operations:readonly MixedOperation[]){
  if(!frontier||frontier.version!==1||!Array.isArray(frontier.anchorNames)||
    !frontier.anchorNames.every(name=>typeof name==='string')||new Set(frontier.anchorNames).size!==frontier.anchorNames.length||
    !Number.isSafeInteger(frontier.anchorClock)||frontier.anchorClock<0)throw Error('Invalid anchored operation boundary')
  const names=new Set(frontier.anchorNames)
  for(const op of operations){
    if(names.has(storageJournalPrefix(op.store)+op.mutation.id))throw Error('Operation ID already included in legacy anchor')
    // Ordinary fields cannot be retroactively replayed against an anchor.
    // Preserve ambiguous or clock-regressed legacy evidence for review.
    if(op.mutation.clock<=frontier.anchorClock)throw Error('Operation clock precedes legacy anchor; recovery review required')
  }
}
export function planLegacyReconciliation(previous:LegacyFrontier,input:LearningSource){
  const frontier=structuredClone(previous),current=structuredClone(input)
  if(frontier.version!==1||!Array.isArray(frontier.baseProjections)||frontier.baseProjections.length!==4||
    frontier.baseProjections.some(p=>p!==null&&typeof p!=='string'))throw Error('Invalid legacy reconciliation frontier')
  validateLearningSource(frontier.source)
  assertNewEventOperations(frontier,[])
  const knownNames=new Set(frontier.source.stores.flatMap(store=>store.rows.map(row=>row.name)))
  if(frontier.anchorNames.some(name=>!knownNames.has(name)))throw Error('Legacy anchor evidence missing')
  validateLearningSource(current)
  const expected=validateLearningSource(withProjections(current,frontier.baseProjections)).records
  const decodedProjection=validateLearningSource(projectionOnly(current)).records
  const operations:MixedOperation[]=[]
  for(const [i,old] of frontier.source.stores.entries()){
    const now=current.stores[i]
    if(now.key!==old.key)throw Error('Legacy source store identity changed')
    const live=new Map(now.rows.map(row=>[row.name,row.raw])),known=new Set<string>()
    for(const row of old.rows){
      if(!live.has(row.name))throw Error('Legacy journal deletion requires recovery review')
      if(live.get(row.name)!==row.raw)throw Error('Legacy journal rewrite requires recovery review')
      known.add(row.name)
    }
    if(now.projection!==old.projection){
      // Normal old pages write a derived projection after journaling.
      // Accept only the fully verified legacy replay result, not a whole
      // record replacement or an ambiguous intermediate projection.
      if(now.projection===null||stableValue(decodedProjection[now.key])!==stableValue(expected[now.key]))
        throw Error('Legacy projection diverged; reopen old tabs or preserve recovery evidence')
    }
    for(const row of now.rows)if(!known.has(row.name)){
      const mutation=decodeStorageMutation(JSON.parse(row.raw))
      if(!mutation)throw Error('Invalid new legacy operation')
      operations.push({store:now.key,mutation})
    }
  }
  assertNewEventOperations(frontier,operations)
  return {operations,frontier:{...frontier,source:current},
    changed:JSON.stringify(frontier.source)!==JSON.stringify(current),activationAllowed:false as const}
}


/** A legacy before-list can contain evidence not present in the captured
 * anchor or in any known new addition. Never silently omit that history. */
export function assertLegacyHistoryCovered(records:LearningRecords,source:LearningSource){
  const expected=validateLearningSource(source).records['n1-progress'].readingAttempts
  const actual=records['n1-progress'].readingAttempts
  for(const [question,history] of Object.entries(expected)){
    const counts=new Map<string,number>()
    for(const attempt of actual[question]??[]){
      const key=stableAttemptValue(attempt);counts.set(key,(counts.get(key)??0)+1)
    }
    for(const attempt of history){
      const key=stableAttemptValue(attempt),count=counts.get(key)??0
      if(!count)throw Error('Legacy history has uncovered evidence; recovery review required')
      counts.set(key,count-1)
    }
  }
}
