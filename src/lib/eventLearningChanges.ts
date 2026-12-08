// Event-v2's durable meaning is the newly observed additions, not a
// second copy of all previously acknowledged attempts. Legacy replay and
// imported legacy raw evidence retain the v1 format unchanged.
import {stableAttemptValue,storageChanges,type StorageChange} from './storageMerge.ts'
import type {LearningRecords} from './progressBackup.ts'
import type {ReadingAttempt,StoredProgress} from '../types.ts'

type Key=keyof LearningRecords
const own=(v:object,k:string)=>Object.hasOwn(v,k)
function mapChanges(before:Record<string,unknown>,after:Record<string,unknown>,path:string[]){
  if(before===after)return []
  const result:StorageChange[]=[]
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
    if(!own(after,key))result.push({kind:'remove',path:[...path,key]})
    else if(!own(before,key)||!Object.is(before[key],after[key]))
      result.push({kind:'set',path:[...path,key],value:after[key]})
  }
  return result
}
function addedAttempts(before:ReadingAttempt[],after:ReadingAttempt[]){
  if(before===after)return []
  if(!Array.isArray(before)||!Array.isArray(after)||after.length<before.length)
    throw Error('Event histories cannot be removed')
  // A rendered answer action appends to an immutable, shared history.
  // Verify the observed prefix by identity; no JSON encoding or copying
  // old attempts. General import uses exact canonical multiplicities.
  if(before.every((item,i)=>Object.is(item,after[i])))return after.slice(before.length)
  const remaining=new Map<string,number>(),next=new Map<string,{count:number;value:ReadingAttempt}>()
  for(const item of before){
    const key=stableAttemptValue(item);remaining.set(key,(remaining.get(key)??0)+1)
  }
  for(const item of after){
    const key=stableAttemptValue(item);next.set(key,{count:(next.get(key)?.count??0)+1,value:item})
  }
  const result:ReadingAttempt[]=[]
  for(const [key,count] of remaining)if((next.get(key)?.count??0)<count)throw Error('Event histories cannot be removed')
  for(const [key,item] of next)for(let i=remaining.get(key)??0;i<item.count;i++)result.push(item.value)
  return result
}
function progressChanges(before:StoredProgress,after:StoredProgress){
  if(before===after)return []
  if(after.version!==2||Object.keys(after).length!==6||!['version','vocab','grammar','readingAnswers','readingAttempts','studyDates'].every(k=>own(after,k)))
    throw Error('Unsupported event progress shape')
  const changes:StorageChange[]=[]
  for(const field of ['vocab','grammar','readingAnswers'] as const)
    changes.push(...mapChanges(before[field],after[field],[field]))
  if(before.readingAttempts!==after.readingAttempts){
    for(const q of new Set([...Object.keys(before.readingAttempts),...Object.keys(after.readingAttempts)])){
      const old=own(before.readingAttempts,q)?before.readingAttempts[q]:[]
      const next=own(after.readingAttempts,q)?after.readingAttempts[q]:[]
      const add=addedAttempts(old,next)
      if(add.length)changes.push({kind:'attempts',path:['readingAttempts',q],before:[],add})
    }
  }
  if(before.studyDates!==after.studyDates){
    const old=new Set(before.studyDates),next=new Set(after.studyDates)
    const add=[...next].filter(day=>!old.has(day)),remove=[...old].filter(day=>!next.has(day))
    if(add.length||remove.length)changes.push({kind:'members',path:['studyDates'],add,remove})
  }
  return changes
}
export function eventStorageChanges<K extends Key>(key:K,before:LearningRecords[K],after:LearningRecords[K]):StorageChange[]{
  if(key==='n1-progress')return progressChanges(before as StoredProgress,after as StoredProgress)
  // Non-progress maps are small. Retain the proven general diff.
  return storageChanges(before,after)
}
